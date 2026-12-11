import { Account, Client, Storage } from 'appwrite';
import { RuntimeConfig } from '../types/vidora';

let cachedConfig: RuntimeConfig | null = null;
let appwriteClient: Client | null = null;
let appwriteAccount: Account | null = null;
let appwriteStorage: Storage | null = null;

// Hold short-lived Appwrite JWT strictly in memory (never localStorage)
let memoryJwt: { token: string; expiresAt: number } | null = null;

export async function loadRuntimeConfig(forceRefresh = false): Promise<RuntimeConfig> {
  if (cachedConfig && !forceRefresh) return cachedConfig;

  const res = await fetch('/api/config');
  if (!res.ok) {
    throw new Error('Failed to load VIDORA server configuration.');
  }
  const data = (await res.json()) as RuntimeConfig;
  cachedConfig = data;

  if (data.endpoint && data.projectId) {
    appwriteClient = new Client().setEndpoint(data.endpoint).setProject(data.projectId);
    appwriteAccount = new Account(appwriteClient);
    appwriteStorage = new Storage(appwriteClient);
  } else {
    appwriteClient = null;
    appwriteAccount = null;
    appwriteStorage = null;
  }

  return data;
}

export function getAppwriteServices(): {
  client: Client | null;
  account: Account | null;
  storage: Storage | null;
  config: RuntimeConfig | null;
} {
  return {
    client: appwriteClient,
    account: appwriteAccount,
    storage: appwriteStorage,
    config: cachedConfig,
  };
}

export function clearMemoryJwt(): void {
  memoryJwt = null;
}

export async function getFreshJwt(): Promise<string | null> {
  if (!appwriteAccount) return null;
  const now = Date.now();
  if (memoryJwt && memoryJwt.expiresAt > now + 30_000) {
    return memoryJwt.token;
  }

  try {
    const res = await appwriteAccount.createJWT();
    // Appwrite JWTs last 15 minutes; refresh after 12 minutes
    memoryJwt = {
      token: res.jwt,
      expiresAt: now + 12 * 60 * 1000,
    };
    return res.jwt;
  } catch {
    memoryJwt = null;
    return null;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit & { requireAuth?: boolean } = {}
): Promise<T> {
  const { requireAuth = true, headers, ...rest } = options;
  const finalHeaders = new Headers(headers || {});

  if (!finalHeaders.has('Content-Type') && rest.body && !(rest.body instanceof FormData)) {
    finalHeaders.set('Content-Type', 'application/json');
  }

  if (requireAuth) {
    const jwt = await getFreshJwt();
    if (jwt) {
      finalHeaders.set('Authorization', `Bearer ${jwt}`);
    }
  } else {
    // Optionally attach JWT if logged in (e.g. private video playback check)
    const jwt = await getFreshJwt().catch(() => null);
    if (jwt) {
      finalHeaders.set('Authorization', `Bearer ${jwt}`);
    }
  }

  const resp = await fetch(url, {
    ...rest,
    headers: finalHeaders,
  });

  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = { error: text || 'Unexpected server response.' };
  }

  if (!resp.ok) {
    const msg = typeof parsed.error === 'string' ? parsed.error : `Request failed (${resp.status})`;
    throw new Error(msg);
  }

  return parsed as T;
}
