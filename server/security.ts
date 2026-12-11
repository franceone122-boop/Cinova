import crypto from 'node:crypto';
import { getServerConfig } from './config.ts';

export interface VideoAccessPayload {
  videoId: string;
  fileId: string;
  viewerId: string;
  exp: number;
}

export function signVideoAccessToken(payload: Omit<VideoAccessPayload, 'exp'>, ttlSeconds = 3600): string {
  const { signingSecret } = getServerConfig();
  const fullPayload: VideoAccessPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', signingSecret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyVideoAccessToken(token: string, expectedVideoId: string): VideoAccessPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const { signingSecret } = getServerConfig();
  const expectedSig = crypto.createHmac('sha256', signingSecret).update(encoded).digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as VideoAccessPayload;
    if (parsed.videoId !== expectedVideoId) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signUploadToken(userId: string, fileId: string, fileSize: number, mimeType: string): string {
  const { signingSecret } = getServerConfig();
  const payload = {
    userId,
    fileId,
    fileSize,
    mimeType,
    exp: Math.floor(Date.now() / 1000) + 7200,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', signingSecret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyUploadToken(token: string, userId: string, fileId: string): { fileSize: number; mimeType: string } | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const { signingSecret } = getServerConfig();
  const expectedSig = crypto.createHmac('sha256', signingSecret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      userId: string;
      fileId: string;
      fileSize: number;
      mimeType: string;
      exp: number;
    };
    if (parsed.userId !== userId || parsed.fileId !== fileId) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { fileSize: parsed.fileSize, mimeType: parsed.mimeType };
  } catch {
    return null;
  }
}

export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function isValidId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9._-]{1,64}$/.test(value);
}
