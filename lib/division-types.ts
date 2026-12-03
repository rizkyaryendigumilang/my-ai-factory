import type { AgentRole } from '@/types';
import { VPS_URLS } from './vps-config.mjs';

export type AgentSource = 'native' | 'hermes-vps' | 'router9-vps' | 'ollama-vm' | 'custom-vps';

export interface RemoteDispatchResult {
  ok: boolean;
  text?: string;
  content?: string;
  source: string;
  latencyMs: number;
  model?: string;
  raw?: any;
  error?: string;
}

export interface DivisionAgentConfig {
  role: AgentRole;
  divisionTitle: string;
  defaultName: string;
  source: AgentSource;
  agentName: string;
  modelOrProfile: string;
  endpointUrl: string;
  description: string;
}

export const isRemoteDivision = (config?: DivisionAgentConfig): boolean =>
  Boolean(config && config.source !== 'native');

export interface ProviderPreset {
  id: string;
  label: string;
}

export interface ProviderInfo {
  id: AgentSource;
  label: string;
  port: string;
  defaultUrl: string;
  description: string;
  presets: ProviderPreset[];
}

export const PROVIDER_OPTIONS: Record<AgentSource, ProviderInfo> = {
  'hermes-vps': {
    id: 'hermes-vps',
    label: 'Hermes VPS Agent (8444)',
    port: '8444',
    defaultUrl: `${VPS_URLS.hermes}/?profile=`,
    description: 'Autonomous multi-profile agent running on VPS port 8444',
    presets: [
      { id: 'default', label: 'Hermes Default Profile' },
      { id: 'hermes-pm-v1', label: 'Hermes PM Specialist' },
      { id: 'hermes-scout', label: 'Hermes Cloud & Risk Scout' },
      { id: 'hermes-analyst', label: 'Hermes Architecture Analyst' },
      { id: 'hermes-security', label: 'Hermes Security Hardening' },
      { id: 'hermes-coder', label: 'Hermes Fullstack Coder' },
    ],
  },
  'router9-vps': {
    id: 'router9-vps',
    label: '9Router AI Gateway (8443)',
    port: '8443',
    defaultUrl: VPS_URLS.router9,
    description: 'Unified multi-model LLM router on VPS port 8443',
    presets: [
      { id: 'claude-3-5-sonnet', label: 'Claude 3.5 Sonnet' },
      { id: 'deepseek-coder-v2', label: 'DeepSeek Coder V2' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
      { id: 'qwen-2.5-coder', label: 'Qwen 2.5 Coder' },
    ],
  },
  'ollama-vm': {
    id: 'ollama-vm',
    label: 'Ollama VM (Lokal, Gratis)',
    port: 'Bridge / WebUI',
    defaultUrl: VPS_URLS.ollamaChat,
    description: 'Model Ollama VM lokal gratis (DeepSeek & Qwen Coder) via Muse Bridge / Open WebUI',
    presets: [
      { id: 'muse_bridge.ollama-deepseek', label: 'Ollama VM - DeepSeek (lokal, gratis)' },
      { id: 'muse_bridge.ollama-qwen-coder', label: 'Ollama VM - Qwen Coder (lokal, gratis)' },
      { id: 'ollama-deepseek', label: 'Direct Relay DeepSeek (ollama-deepseek)' },
      { id: 'ollama-qwen-coder', label: 'Direct Relay Qwen Coder (ollama-qwen-coder)' },
    ],
  },
  native: {
    id: 'native',
    label: 'Native AI Factory',
    port: 'Local',
    defaultUrl: '/api/agents',
    description: 'Internal engine with local rule-based and direct model execution',
    presets: [
      { id: 'native-stitch', label: 'Stitch UI Specialist' },
      { id: 'gemini-flash', label: 'Gemini Direct API' },
      { id: 'demo-offline', label: 'Deterministic Demo Engine' },
    ],
  },
  'custom-vps': {
    id: 'custom-vps',
    label: 'Kustom VPS Endpoint',
    port: 'Custom',
    defaultUrl: `${VPS_URLS.hermes}/`,
    description: 'Custom self-hosted endpoint or agent pipeline',
    presets: [{ id: 'custom-profile', label: 'Custom Profile' }],
  },
};

const div = (
  role: AgentRole,
  divisionTitle: string,
  defaultName: string,
  source: AgentSource,
  agentName: string,
  modelOrProfile: string,
  endpointUrl: string,
  description: string
): DivisionAgentConfig => ({
  role, divisionTitle, defaultName, source, agentName, modelOrProfile, endpointUrl, description,
});

export const DEFAULT_DIVISIONS: Record<AgentRole, DivisionAgentConfig> = {
  'agent-1-pm': div('agent-1-pm', 'Product Management (BRD & PRD)', 'PM', 'hermes-vps', 'Hermes PM Agent', 'hermes-pm-v1', VPS_URLS.hermesProfile(), 'Menyusun BRD & PRD, mendefinisikan user stories, acceptance criteria, dan skenario bisnis.'),
  'agent-5-ux': div('agent-5-ux', 'UI/UX Design & Token Antarmuka', 'Stitch', 'native', 'Stitch UI Specialist', 'native-stitch', VPS_URLS.router9, 'Mengekstrak design tokens, palet warna, tipografi, dan spesifikasi komponen antarmuka.'),
  'intelligence-risk': div('intelligence-risk', 'Cloud Risk & Estimasi Infrastruktur', 'Scout', 'hermes-vps', 'Hermes Risk Scout', 'hermes-scout', VPS_URLS.hermesProfile(), 'Menganalisis potensi bottleneck, estimasi biaya cloud AWS/GCP, dan kalkulasi skalabilitas.'),
  'agent-4-analyst': div('agent-4-analyst', 'System Analyst (ERD, UML, DFD)', 'Analyst', 'router9-vps', '9Router System Analyst', 'claude-3-5-sonnet', VPS_URLS.router9, 'Merancang arsitektur data ERD, sequence UML, data flow DFD, dan format visual DrawIO.'),
  'tech-stack-security': div('tech-stack-security', 'Security Architect (OWASP Hardening)', 'Security', 'hermes-vps', 'Hermes Security Hardening', 'hermes-security', VPS_URLS.hermesProfile(), 'Mengaudit keamanan OWASP Top 10, validasi input sanitization, dan proteksi credential.'),
  'agent-coder': div('agent-coder', 'Fullstack Next.js Coder (ECC)', 'Coder', 'router9-vps', '9Router DeepSeek Coder', 'deepseek-coder-v2', VPS_URLS.router9, 'Mengonstruksi kode Next.js 15 App Router, TypeScript, dan unit test berbasis ECC.'),
};
