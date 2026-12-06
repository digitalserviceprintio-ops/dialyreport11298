import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { db } from './db.ts';

// Keep session signing secret purely in server memory unless provided via env
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (!raw.projectId || raw.projectId === 'remixed-project-id') return null;
    return raw.projectId;
  } catch {
    return null;
  }
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('Konfigurasi Firebase project belum tersedia.');
  }
  const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
  return getFirebaseAdminAuth(adminApp).verifyIdToken(idToken);
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  username: string;
  role: 'user';
  role_label: string;
  team_id: string | null;
  team_name: string | null;
  position: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function validatePasswordStrength(password: string): string | null {
  const upper = (password.match(/[A-Z]/g) || []).length;
  const lower = (password.match(/[a-z]/g) || []).length;
  const digits = (password.match(/[0-9]/g) || []).length;
  const symbols = (password.match(/[^A-Za-z0-9\s]/g) || []).length;

  const missing: string[] = [];
  if (upper < 1) missing.push('huruf besar (A-Z)');
  if (lower < 1) missing.push('huruf kecil (a-z)');
  if (digits < 1) missing.push('angka (0-9)');
  if (symbols < 1) missing.push('simbol (!@#$...)');
  if (password.length < 6) missing.push('minimal 6 karakter');

  if (missing.length > 0) {
    return `Kata sandi harus mengandung ${missing.join(', ')}.`;
  }
  return null;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function createSessionToken(userId: string): string {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { uid: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { uid: string; exp: number };
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function loadAuthUserById(userId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.username, u.team_id, u.position,
              'user' as role, COALESCE(r.label, 'Pengguna') as role_label, t.name as team_name
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       LEFT JOIN teams t ON t.id = u.team_id
       WHERE u.id = ? AND u.is_active = 1 AND u.deleted_at IS NULL`
    )
    .get(userId) as AuthUser | undefined;
  return row || null;
}

export function hasRegisteredUsers(): boolean {
  const row = db
    .prepare(
      `SELECT COUNT(*) as c FROM users
       WHERE (firebase_uid IS NOT NULL OR password_hash IS NOT NULL)
         AND email_verified = 1
         AND is_active = 1
         AND deleted_at IS NULL`
    )
    .get() as { c: number };
  return row.c > 0;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak valid. Silakan login terlebih dahulu.' });
    return;
  }
  const token = header.slice(7).trim();
  const decoded = verifySessionToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Sesi telah kedaluwarsa. Silakan login ulang.' });
    return;
  }
  const user = loadAuthUserById(decoded.uid);
  if (!user) {
    res.status(401).json({ error: 'Akun pengguna tidak ditemukan atau nonaktif.' });
    return;
  }
  req.user = user;
  next();
}
