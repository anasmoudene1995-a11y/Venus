import type { SafeStaffAiConfig, StaffAiConfig, StaffProviderId } from './types.js';

export interface AiProviderMeta {
  id: StaffProviderId;
  label: string;
  defaultModel: string;
  models: readonly string[];
  keyPlaceholder: string;
  baseUrl: string;
}

const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com';
const OPENAI_BASE_URL = 'https://api.openai.com/v1';
const ANTHROPIC_BASE_URL = 'https://api.anthropic.com/v1';

export const AI_PROVIDERS: Record<StaffProviderId, AiProviderMeta> = {
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    defaultModel: 'deepseek-reasoner',
    models: ['deepseek-reasoner', 'deepseek-chat'],
    keyPlaceholder: 'sk-xxxxxxxxxxxxxxxxxxxxxxxx',
    baseUrl: DEEPSEEK_BASE_URL
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-pro',
    models: ['gemini-2.5-pro', 'gemini-2.5-flash'],
    keyPlaceholder: 'AIzaSyxxxxxxxxxxxxxxxxxxxx',
    baseUrl: GEMINI_BASE_URL
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o',
    models: ['gpt-4o', 'o3-mini'],
    keyPlaceholder: 'sk-proj-xxxxxxxxxxxxxxxxxx',
    baseUrl: OPENAI_BASE_URL
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    defaultModel: 'claude-sonnet-4-6',
    models: ['claude-sonnet-4-6', 'claude-opus-4-6'],
    keyPlaceholder: 'sk-ant-xxxxxxxxxxxxxxxxxx',
    baseUrl: ANTHROPIC_BASE_URL
  },
  custom: {
    id: 'custom',
    label: 'Autre modèle',
    defaultModel: '',
    models: [],
    keyPlaceholder: 'Clé API du fournisseur choisi',
    baseUrl: ''
  }
};

export const AI_PROVIDER_LIST: readonly AiProviderMeta[] = [
  AI_PROVIDERS.deepseek,
  AI_PROVIDERS.gemini,
  AI_PROVIDERS.openai,
  AI_PROVIDERS.anthropic,
  AI_PROVIDERS.custom
];

export function defaultStaffAiConfig(): StaffAiConfig {
  return {
    configured: false,
    provider: 'deepseek',
    model: 'deepseek-reasoner',
    customModel: '',
    apiKey: '',
    baseUrl: AI_PROVIDERS.deepseek.baseUrl,
    anonymize: true
  };
}

export function isStaffProviderId(value: unknown): value is StaffProviderId {
  return typeof value === 'string' && Object.hasOwn(AI_PROVIDERS, value);
}

export function getActiveModelLabel(cfg: Pick<SafeStaffAiConfig, 'provider' | 'model' | 'customModel'>): string {
  const prov = AI_PROVIDERS[cfg.provider];
  const provLabel = prov ? prov.label : cfg.provider;
  const modelLabel = cfg.model || cfg.customModel || 'Modèle non défini';
  return `${provLabel} · ${modelLabel}`;
}
