import { DEFAULT_FACTORY_SETTINGS as _DEFAULTS } from '../lib/vps-config.mjs';

export interface AISettings {
  geminiApiKey: string;
  hasGeminiKey?: boolean;
  primaryModel: string;
  fallbackModels: string[];
  routerUrl: string;
  routerApiKey: string;
  hasRouterKey?: boolean;
  mockMode: boolean;
}

export interface VPSSettings {
  hermesEndpoint: string;
  openWebUiEndpoint: string;
  pocketbaseUrl: string;
  storeDriver: 'auto' | 'file' | 'pocketbase';
}

export interface GitHubSettings {
  githubToken: string;
  hasGithubToken?: boolean;
  defaultOwner: string;
  defaultRepo: string;
  targetBranch: string;
  autoPushOnSuccess: boolean;
}

export interface OrchestrationSettings {
  kikyApprovalGates: 'strict' | 'autonomous';
  loggingLevel: 'debug' | 'info' | 'warn' | 'error';
  divisionRouting: Record<string, 'gemini' | 'hermes' | 'antigravity'>;
}

export interface AppearanceSettings {
  frostedGlass: boolean;
  reducedMotion: boolean;
  soundEffects: boolean;
  voiceLanguage: 'id-ID' | 'en-US';
  autoSubmitVoiceSilence: boolean;
}

export interface FactorySettings {
  ai: AISettings;
  vps: VPSSettings;
  github: GitHubSettings;
  orchestration: OrchestrationSettings;
  appearance: AppearanceSettings;
  updatedAt?: string;
}

export const DEFAULT_FACTORY_SETTINGS: FactorySettings = _DEFAULTS;
