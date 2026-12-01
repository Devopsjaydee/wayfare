import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD?.trim() || 'Qwerty@12345';
const ADMIN_SECRET =
  process.env.ADMIN_SESSION_SECRET?.trim() ||
  process.env.SESSION_SECRET?.trim() ||
  'wayfare-admin-fallback-secret-v1';

const ADMIN_TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

export interface AdminRequest extends Request {
  admin?: { role: 'admin' };
}

function sign(encoded: string): string {
  return crypto.createHmac('sha256', ADMIN_SECRET).update(encoded).digest('base64url');
}

export function issueAdminToken(): string {
  const payload = { role: 'admin', exp: Date.now() + ADMIN_TOKEN_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encoded}.${sign(encoded)}`;
}

export function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const expected = sign(encoded);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return payload.role === 'admin' && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

export function checkAdminPassword(password: string): boolean {
  const provided = Buffer.from(String(password));
  const expected = Buffer.from(ADMIN_PASSWORD);
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

export function requireAdmin(req: AdminRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  if (!verifyAdminToken(header.slice(7).trim())) {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
    return;
  }
  req.admin = { role: 'admin' };
  next();
}
