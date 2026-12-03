export const VPS_HOST = process.env.NEXT_PUBLIC_VPS_HOST || '43.156.236.102';

export const VPS_URLS = {
  hermes: `https://${VPS_HOST}:8444`,
  hermesProfile: (profile = 'default') =>
    `https://${VPS_HOST}:8444/?profile=${encodeURIComponent(profile)}`,
  hermesChat: `https://${VPS_HOST}:8444/v1/chat/completions`,
  router9: `https://${VPS_HOST}:8443/`,
  router9Base: `https://${VPS_HOST}:8443`,
  router9Chat: `https://${VPS_HOST}:8443/v1/chat/completions`,
  ollamaChat: `https://${VPS_HOST}/api/chat/completions`,
  openWebUi: `https://${VPS_HOST}:8080`,
  sandbox: (port, defaultPort = 3006) =>
    port === defaultPort ? `https://${VPS_HOST}/sandbox-live/` : `https://${VPS_HOST}/sandbox/${port}/`,
};

/** @type {import('../types/settings').FactorySettings} */
export const DEFAULT_FACTORY_SETTINGS = {
  ai: {
    geminiApiKey: '',
    primaryModel: 'gemini-3.5-flash-lite',
    fallbackModels: ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-2.0-flash'],
    routerUrl: VPS_URLS.router9Base,
    routerApiKey: '',
    mockMode: false,
  },
  vps: {
    hermesEndpoint: VPS_URLS.hermes,
    openWebUiEndpoint: VPS_URLS.openWebUi,
    pocketbaseUrl: 'http://127.0.0.1:8090',
    storeDriver: 'auto',
  },
  github: {
    githubToken: '',
    defaultOwner: '',
    defaultRepo: '',
    targetBranch: 'main',
    autoPushOnSuccess: false,
  },
  orchestration: {
    kikyApprovalGates: 'strict',
    loggingLevel: 'info',
    divisionRouting: {
      research: 'gemini',
      analyst: 'gemini',
      designer: 'gemini',
      architect: 'gemini',
      frontend: 'gemini',
      backend: 'gemini',
      qa: 'gemini',
      devops: 'hermes',
    },
  },
  appearance: {
    frostedGlass: true,
    reducedMotion: false,
    soundEffects: true,
    voiceLanguage: 'id-ID',
    autoSubmitVoiceSilence: true,
  },
};
