import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserProfile } from '../shared/types.ts';
import { mutateDb, type StoredUser } from './db.ts';

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export interface AuthenticatedRequest extends Request {
  authUser?: {
    userId: string;
    email: string;
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const hashBuf = Buffer.from(hashHex, 'hex');
  if (derivedBuf.length !== hashBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, hashBuf);
}

export function issueAuthToken(userId: string, email: string): string {
  const payload = {
    sub: userId,
    email,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): { userId: string; email: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      sub?: string;
      email?: string;
      exp?: number;
    };
    if (!payload.sub || !payload.email || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    return { userId: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

export function toPublicUser(user: StoredUser): UserProfile {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    walletBalance: user.walletBalance,
    totalRewardsEarned: user.totalRewardsEarned,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    lastSeenAt: user.lastSeenAt,
    loginCount: user.loginCount,
  };
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = verifyAuthToken(token);
    if (verified) {
      req.authUser = verified;
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifyAuthToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.authUser = verified;
  next();
}

export async function registerUser(input: {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
}): Promise<{ token: string; user: UserProfile }> {
  const fullName = input.fullName.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (fullName.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }
  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  return mutateDb((draft) => {
    const existing = draft.users.find((u) => u.email === email);
    if (existing) {
      throw new Error('An account with this email already exists. Please sign in.');
    }

    const now = new Date().toISOString();
    const user: StoredUser = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      fullName,
      email,
      phone: input.phone?.trim() || '',
      walletBalance: 0,
      totalRewardsEarned: 0,
      passwordHash: hashPassword(password),
      createdAt: now,
      lastLoginAt: now,
      lastSeenAt: now,
      loginCount: 1,
    };

    draft.users.push(user);
    const token = issueAuthToken(user.id, user.email);
    return { token, user: toPublicUser(user) };
  });
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<{ token: string; user: UserProfile }> {
  const email = input.email.trim().toLowerCase();

  return mutateDb((draft) => {
    const user = draft.users.find((u) => u.email === email);

    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new Error('Invalid email or password.');
    }

    const now = new Date().toISOString();
    user.lastLoginAt = now;
    user.lastSeenAt = now;
    user.loginCount = (user.loginCount || 0) + 1;

    const token = issueAuthToken(user.id, user.email);
    return { token, user: toPublicUser(user) };
  });
}
