import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { authFetch, getApiUrl } from '@/lib/apiAuth';
import { ApiKeyManager } from '@/lib/apiKeyManager';
import { getSecureGroqKey, setSecureGroqKey } from '@/lib/secureStorage';

export interface GroqSystemConfig {
  apiKey: string;
  defaultModel: string;
  monthlyTokenLimit: number;
  systemPrompt?: string;
  temperature?: number;
}

export interface SmtpSystemConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  secure?: boolean;
}

export interface PlatformSystemConfig {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  cbtEnabled: boolean;
  tournamentsEnabled: boolean;
  studyRoomsEnabled: boolean;
  jambDate: string;
  telegramSupportLink: string;
  telegramAnnouncementLink: string;
  whatsappSupportNumber: string;
}

export type GroqConfig = GroqSystemConfig;
export type SmtpConfig = SmtpSystemConfig;
export type PlatformControls = PlatformSystemConfig;

export interface FullSystemConfig {
  groq: GroqSystemConfig;
  smtp: SmtpSystemConfig;
  platform: PlatformSystemConfig;
}

export const testGroqKeyLive = async (apiKey: string, model?: string) => {
  const result = await testGroqConnection(apiKey, model);
  return {
    success: result.ok,
    message: result.message || (result.ok ? 'GROQ API connection successful' : 'GROQ API connection failed'),
    latency: result.latencyMs
  };
};

const DEPRECATED_OR_INVALID_GROQ_MODELS: Record<string, string> = {
  'qwen/qwen3-32b': 'qwen/qwen3.8-27b',
  'qwen3-32b': 'qwen/qwen3.8-27b',
  'qwen/qwen3.6-27b': 'qwen/qwen3.8-27b',
  'qwen3.8-27b': 'qwen/qwen3.8-27b',
  'qwen3.6-27b': 'qwen/qwen3.8-27b',
};

export function normalizeGroqModelClient(model?: string | null): string {
  const m = String(model || '').trim();
  if (!m) return 'openai/gpt-oss-120b';
  return DEPRECATED_OR_INVALID_GROQ_MODELS[m] || m;
}

const DEFAULT_GROQ_CONFIG: GroqSystemConfig = {
  apiKey: '',
  defaultModel: 'openai/gpt-oss-120b',
  monthlyTokenLimit: 5000000,
  systemPrompt: 'You are Scholars Resort AI, a world-class Nigerian UTME and WASSCE academic tutor specialized in JAMB syllabus, step-by-step problem breakdown, and student mentorship.',
  temperature: 0.7
};

const DEFAULT_SMTP_CONFIG: SmtpSystemConfig = {
  host: 'smtp.gmail.com',
  port: 587,
  user: 'admitwise2@gmail.com',
  pass: '',
  from: 'Scholars Resort <admitwise2@gmail.com>',
  secure: false
};

const DEFAULT_PLATFORM_CONFIG: PlatformSystemConfig = {
  maintenanceMode: false,
  maintenanceMessage: 'We are currently undergoing scheduled server upgrades to enhance your CBT experience.',
  cbtEnabled: true,
  tournamentsEnabled: true,
  studyRoomsEnabled: true,
  jambDate: '2026-04-15T08:00:00',
  telegramSupportLink: 'https://t.me/+6dtsZgQpwrNhZDM8',
  telegramAnnouncementLink: 'https://t.me/+9WU6HrQE6DJhYTRk',
  whatsappSupportNumber: '2348000000000'
};

/**
 * Fetch all system configurations from authoritative admin_settings table with runtime fallback
 */
export async function fetchAllSystemConfigs(): Promise<FullSystemConfig> {
  const result: FullSystemConfig = {
    groq: { ...DEFAULT_GROQ_CONFIG },
    smtp: { ...DEFAULT_SMTP_CONFIG },
    platform: { ...DEFAULT_PLATFORM_CONFIG }
  };

  try {
    // 1. Try server-side API first for fresh, secure server configs
    const res = await authFetch('/api/admin/system-configs');
    if (res.ok) {
      const data = await res.json();
      if (data.configs) {
        if (data.configs.groq) {
          result.groq = {
            ...result.groq,
            ...data.configs.groq,
            defaultModel: normalizeGroqModelClient(data.configs.groq.defaultModel)
          };
        }
        if (data.configs.smtp) result.smtp = { ...result.smtp, ...data.configs.smtp };
        if (data.configs.platform) result.platform = { ...result.platform, ...data.configs.platform };
        return result;
      }
    }
  } catch (_) {}

  // 2. Direct Supabase Query fallback from authoritative admin_settings table
  try {
    const { safeSupabaseQuery } = await import('@/lib/safeSupabase');
    const adminRes = await safeSupabaseQuery<any[]>(
      supabase.from('admin_settings').select('*'),
      { contextName: 'SystemConfigService.admin_settings', fallbackValue: [] }
    );
    const adminRows = adminRes.data || [];
    if (adminRows && adminRows.length > 0) {
      adminRows.forEach((row: any) => {
        if (row.setting_key === 'ai_api_keys' && row.setting_value) {
          if (row.setting_value.groq && !result.groq.apiKey) result.groq.apiKey = row.setting_value.groq;
          if (row.setting_value.default_model) result.groq.defaultModel = normalizeGroqModelClient(row.setting_value.default_model);
        }
        if (row.setting_key === 'api_keys' && row.setting_value) {
          const v = row.setting_value;
          if (v.smtp_host) result.smtp.host = v.smtp_host;
          if (v.smtp_port) result.smtp.port = Number(v.smtp_port) || 587;
          if (v.smtp_user) result.smtp.user = v.smtp_user;
          if (v.smtp_pass && !result.smtp.pass) result.smtp.pass = v.smtp_pass;
          if (v.smtp_from) result.smtp.from = v.smtp_from;
          if (v.groq && !result.groq.apiKey) result.groq.apiKey = v.groq;
        }
        if (row.setting_key === 'system_config' && row.setting_value?.groq) {
          const g = row.setting_value.groq;
          if (g.apiKey && !result.groq.apiKey) result.groq.apiKey = g.apiKey;
          if (g.defaultModel) result.groq.defaultModel = normalizeGroqModelClient(g.defaultModel);
          if (g.monthlyTokenLimit) result.groq.monthlyTokenLimit = Number(g.monthlyTokenLimit) || 5000000;
        }
        if (row.setting_key === 'maintenance_mode' && row.setting_value) {
          result.platform.maintenanceMode = !!row.setting_value.enabled;
          if (row.setting_value.message) result.platform.maintenanceMessage = row.setting_value.message;
        }
        if (row.setting_key === 'feature_toggles' && row.setting_value) {
          result.platform.cbtEnabled = row.setting_value.cbt_enabled !== false;
          result.platform.tournamentsEnabled = row.setting_value.tournaments_enabled !== false;
          result.platform.studyRoomsEnabled = row.setting_value.study_rooms_enabled !== false;
        }
      });
    }
  } catch (err) {
    console.warn('[SystemConfigService] Notice loading configs:', err);
  }

  // Check Secure Storage (IndexedDB via ApiKeyManager) if not loaded from database
  if (!result.groq.apiKey) {
    try {
      const secKey = await ApiKeyManager.getGroqApiKey();
      if (secKey) {
        result.groq.apiKey = secKey;
      }
    } catch {}
  }

  // Fallback to environment variable if set
  if (!result.groq.apiKey) {
    result.groq.apiKey = import.meta.env.VITE_GROQ_API_KEY || '';
  }

  result.groq.defaultModel = normalizeGroqModelClient(result.groq.defaultModel);
  return result;
}

/**
 * Save full system configurations to authoritative admin_settings table
 */
export async function saveAllSystemConfigs(configs: FullSystemConfig): Promise<{ success: boolean; error?: string }> {
  try {
    const normalizedModel = normalizeGroqModelClient(configs.groq?.defaultModel);
    const sanitizedConfigs: FullSystemConfig = {
      ...configs,
      groq: {
        ...configs.groq,
        apiKey: String(configs.groq?.apiKey || '').trim(),
        defaultModel: normalizedModel
      }
    };

    // 0. Sync Secure IndexedDB via ApiKeyManager and localStorage
    try {
      if (sanitizedConfigs.groq.apiKey) {
        await ApiKeyManager.setGroqApiKey(sanitizedConfigs.groq.apiKey);
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('groq_api_key', sanitizedConfigs.groq.apiKey);
        }
      } else {
        await ApiKeyManager.removeGroqApiKey().catch(() => {});
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('groq_api_key');
        }
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('system_config', JSON.stringify(sanitizedConfigs));
      }
    } catch {}

    // 1. Post to Server-Side API Endpoint for immediate runtime synchronization
    let apiSuccess = false;
    let apiErrorMsg = '';
    try {
      const apiRes = await authFetch(getApiUrl('/api/admin/system-configs'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitizedConfigs)
      });

      const data = await apiRes.json().catch(() => ({}));
      if (apiRes.ok && data.success) {
        apiSuccess = true;
      } else {
        apiErrorMsg = data?.error || `HTTP ${apiRes.status}`;
      }
    } catch (apiErr: any) {
      apiErrorMsg = apiErr?.message || 'Server API unavailable';
      console.warn('[SystemConfigService] API save notice:', apiErr);
    }

    // 2. Direct admin_settings table upserts
    let supabaseSuccess = false;
    let supabaseErrorMsg = '';
    try {
      const { error: sbError } = await supabase.from('admin_settings').upsert([
        {
          setting_key: 'ai_api_keys',
          setting_value: { groq: sanitizedConfigs.groq.apiKey, default_model: normalizedModel },
          updated_at: new Date().toISOString()
        },
        {
          setting_key: 'api_keys',
          setting_value: {
            smtp_host: sanitizedConfigs.smtp.host,
            smtp_port: sanitizedConfigs.smtp.port,
            smtp_user: sanitizedConfigs.smtp.user,
            smtp_pass: sanitizedConfigs.smtp.pass,
            smtp_from: sanitizedConfigs.smtp.from,
            groq: sanitizedConfigs.groq.apiKey
          },
          updated_at: new Date().toISOString()
        },
        {
          setting_key: 'maintenance_mode',
          setting_value: {
            enabled: sanitizedConfigs.platform.maintenanceMode,
            message: sanitizedConfigs.platform.maintenanceMessage
          },
          updated_at: new Date().toISOString()
        },
        {
          setting_key: 'feature_toggles',
          setting_value: {
            cbt_enabled: sanitizedConfigs.platform.cbtEnabled,
            tournaments_enabled: sanitizedConfigs.platform.tournamentsEnabled,
            study_rooms_enabled: sanitizedConfigs.platform.studyRoomsEnabled
          },
          updated_at: new Date().toISOString()
        },
        {
          setting_key: 'system_config',
          setting_value: sanitizedConfigs,
          updated_at: new Date().toISOString()
        }
      ], { onConflict: 'setting_key' });

      if (!sbError) {
        supabaseSuccess = true;
      } else {
        supabaseErrorMsg = sbError.message;
      }
    } catch (sbErr: any) {
      supabaseErrorMsg = sbErr?.message || 'Supabase upsert failed';
    }

    if (!apiSuccess && !supabaseSuccess) {
      return {
        success: false,
        error: `Could not persist settings (${apiErrorMsg || 'Server save failed'}; ${supabaseErrorMsg || 'Database save failed'})`
      };
    }

    return { success: true };
  } catch (err: any) {
    console.error('[SystemConfigService] Save error:', err);
    return { success: false, error: err.message || 'Failed to save system configurations.' };
  }
}

/**
 * Test GROQ API key in real-time
 */
export async function testGroqConnection(apiKey: string, model: string = 'openai/gpt-oss-120b'): Promise<{ ok: boolean; latencyMs?: number; message?: string; testedModel?: string }> {
  try {
    const res = await authFetch('/api/admin/test-groq', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey, model: normalizeGroqModelClient(model) })
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success) {
      return {
        ok: true,
        latencyMs: data.latencyMs,
        testedModel: data.testedModel,
        message: data.message || 'GROQ API connection verified successfully!'
      };
    }

    return { ok: false, message: data.message || data.error || 'Failed to verify GROQ API key.' };
  } catch (err: any) {
    return { ok: false, message: err.message || 'Failed to connect to GROQ API server.' };
  }
}

/**
 * Test SMTP connection and dispatch probe email
 */
export async function testSmtpConnection(smtp: SmtpSystemConfig, targetEmail?: string): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await authFetch('/api/admin/test-smtp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host: smtp.host, port: smtp.port, user: smtp.user, pass: smtp.pass, fromEmail: smtp.from, testRecipient: targetEmail })
    });

    if (res.ok) {
      const data = await res.json();
      return { ok: data.success, message: data.message };
    }
    const errData = await res.json().catch(() => ({}));
    return { ok: false, message: errData?.error || 'SMTP server rejected credentials.' };
  } catch (err: any) {
    return { ok: false, message: err.message || 'SMTP diagnostic request failed.' };
  }
}
