import https from 'node:https';
import type { AgentRole } from '@/types';
import type { DivisionAgentConfig, RemoteDispatchResult } from './division-types';
import { extractJsonFromText } from './json-extract';
import {
  isCircuitOpen,
  recordEndpointSuccess,
  recordEndpointFailure,
} from './circuit-breaker';
import { VPS_URLS } from './vps-config.mjs';

const httpsAgent = new https.Agent({ rejectUnauthorized: false });

export { isRemoteDivision } from './division-types';
export { extractJsonFromText } from './json-extract';
export * from './circuit-breaker';

/**
 * Dispatches an agent task to the remote VPS endpoint configured for this division.
 * Supports Hermes VPS (port 8444), 9Router (port 8443 / 20128), and Ollama VM via Open WebUI / Muse Bridge.
 */
export async function dispatchToRemoteAgent(
  role: AgentRole,
  config: DivisionAgentConfig,
  taskPrompt: string,
  systemInstruction?: string,
  options: { timeoutMs?: number; maxTokens?: number } = {}
): Promise<RemoteDispatchResult> {
  const start = Date.now();
  let apiKey = process.env.HERMES_API_KEY || '';
  if (config.source === 'router9-vps') {
    apiKey = process.env.ROUTER_9_API_KEY || '';
  } else if (config.source === 'ollama-vm') {
    apiKey = process.env.OPEN_WEBUI_API_KEY || '';
  }

  let targetUrl = config.endpointUrl?.trim();
  if (!targetUrl) {
    targetUrl =
      config.source === 'router9-vps'
        ? process.env.ROUTER_9_URL || VPS_URLS.router9Chat
        : config.source === 'ollama-vm'
        ? process.env.OPEN_WEBUI_URL || VPS_URLS.ollamaChat
        : process.env.HERMES_VPS_URL || VPS_URLS.hermesChat;
  }

  // Ensure OpenAI-compatible chat completions endpoint if root URL given
  if (
    !targetUrl.includes('/v1/chat/completions') &&
    !targetUrl.includes('/api/chat/completions') &&
    !targetUrl.includes('?profile=')
  ) {
    targetUrl = targetUrl.replace(/\/+$/, '') + '/v1/chat/completions';
  }

  // Fast-fail if circuit breaker is OPEN
  if (isCircuitOpen(targetUrl)) {
    return {
      ok: false,
      source: config.source,
      error: `Circuit breaker OPEN: Endpoint ${targetUrl} sedang istirahat sejenak setelah kegagalan berturut-turut. Beralih ke fallback Gemini.`,
      latencyMs: 0,
    };
  }

  const defaultModel =
    config.source === 'ollama-vm'
      ? role === 'agent-coder'
        ? 'muse_bridge.ollama-qwen-coder'
        : 'muse_bridge.ollama-deepseek'
      : config.source === 'router9-vps'
      ? 'gemini-flash'
      : 'hermes-coder';

  const model = config.modelOrProfile || defaultModel;
  const timeoutMs = options.timeoutMs ?? 75_000;
  const maxTokens = options.maxTokens ?? 8192;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    const payload = {
      model,
      stream: false,
      messages: [
        ...(systemInstruction ? [{ role: 'system', content: systemInstruction }] : []),
        { role: 'user', content: taskPrompt },
      ],
      temperature: 0.2,
      max_tokens: maxTokens,
    };

    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        'X-Agent-Role': role,
        'X-Division': config.divisionTitle,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      // @ts-ignore - custom httpsAgent for self-signed certificates
      agent: targetUrl.startsWith('https:') ? httpsAgent : undefined,
    });

    clearTimeout(timeout);
    const elapsed = Date.now() - start;

    const fallback9Router = (timeoutMs: number) =>
      config.source === 'ollama-vm' && targetUrl !== VPS_URLS.router9Chat
        ? dispatchToRemoteAgent(
            role,
            { ...config, source: 'router9-vps', modelOrProfile: 'gemini-flash', endpointUrl: VPS_URLS.router9Chat },
            taskPrompt,
            systemInstruction,
            { timeoutMs, maxTokens }
          ).catch(() => null)
        : Promise.resolve(null);

    if (!res.ok) {
      recordEndpointFailure(targetUrl);
      const errText = await res.text().catch(() => '');
      const fbRes = await fallback9Router(30_000);
      if (fbRes?.ok) return fbRes;

      return {
        ok: false,
        source: config.source,
        error: `HTTP ${res.status}: ${errText.slice(0, 200)}`,
        latencyMs: elapsed,
      };
    }

    const data = await res.json().catch(() => null);
    const content =
      data?.choices?.[0]?.message?.content ??
      data?.response ??
      data?.output ??
      (typeof data === 'string' ? data : JSON.stringify(data));

    recordEndpointSuccess(targetUrl);

    return {
      ok: true,
      text: content,
      source: `${config.source} (${model})`,
      latencyMs: elapsed,
    };
  } catch (err: any) {
    recordEndpointFailure(targetUrl);
    if (config.source === 'ollama-vm') {
      const fbRes = await dispatchToRemoteAgent(
        role,
        { ...config, source: 'router9-vps', modelOrProfile: 'gemini-flash', endpointUrl: VPS_URLS.router9Chat },
        taskPrompt,
        systemInstruction,
        { timeoutMs: 20_000, maxTokens }
      ).catch(() => null);
      if (fbRes?.ok) return fbRes;
    }

    return {
      ok: false,
      source: config.source,
      error: `Remote dispatch error: ${err?.message || err}`,
      latencyMs: Date.now() - start,
    };
  }
}
