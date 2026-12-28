/**
 * Email Authentication Service for PitchChronicle.
 * - Supports Supabase Cloud Auth automatically when VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY are configured.
 * - Defaults to built-in Web Crypto (SHA-256 + random salt) IndexedDB Email Auth so GitHub Pages works 100% out-of-the-box!
 */

import { idbGetUser, idbPutUser } from './idbStore';

export interface AuthUser {
  email: string;
  nickname: string;
  provider: 'local' | 'supabase';
  created_at: string;
}

const SESSION_KEY = 'fm_auth_session_v1';
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
export const IS_CLOUD_AUTH = Boolean(SUPABASE_URL && SUPABASE_KEY);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function bufToHex(buf: ArrayBuffer | Uint8Array): string {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(text: string): Promise<string> {
  if (crypto?.subtle) {
    const enc = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest('SHA-256', enc);
    return bufToHex(hash);
  }
  // Fallback deterministic hash if subtle crypto unavailable on non-HTTPS origin
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function randomSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bufToHex(bytes);
}

export function getCurrentUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw);
    if (u && typeof u.email === 'string') return u;
    return null;
  } catch {
    return null;
  }
}

function setSession(user: AuthUser | null) {
  if (!user) localStorage.removeItem(SESSION_KEY);
  else localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function logoutUser() {
  setSession(null);
  localStorage.removeItem('fm_active_save');
}

export async function registerWithEmail(emailRaw: string, password: string, nicknameRaw: string): Promise<AuthUser> {
  const email = emailRaw.trim().toLowerCase();
  const nickname = nicknameRaw.trim() || email.split('@')[0];

  if (!EMAIL_RE.test(email)) throw new Error('请输入有效的电子邮箱地址（如 name@example.com）');
  if (password.length < 6) throw new Error('密码长度不能少于 6 位');

  if (IS_CLOUD_AUTH) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify({ email, password, data: { nickname } }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.msg || data.error_description || '云端邮箱注册失败');
    const user: AuthUser = { email, nickname, provider: 'supabase', created_at: new Date().toISOString() };
    setSession(user);
    return user;
  }

  const existing = await idbGetUser(email);
  if (existing) throw new Error('该邮箱已被注册，请直接切换到「邮箱登录」');

  const salt = randomSalt();
  const password_hash = await sha256Hex(`${salt}:${password}`);
  const now = new Date().toISOString();
  await idbPutUser({
    email,
    nickname,
    salt,
    password_hash,
    created_at: now,
    last_login_at: now,
  });

  const user: AuthUser = { email, nickname, provider: 'local', created_at: now };
  setSession(user);
  return user;
}

export async function loginWithEmail(emailRaw: string, password: string): Promise<AuthUser> {
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('请输入有效的电子邮箱地址');
  if (!password) throw new Error('请输入登录密码');

  if (IS_CLOUD_AUTH) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error_description || data.msg || '邮箱或密码错误');
    const nickname = data.user?.user_metadata?.nickname || email.split('@')[0];
    const user: AuthUser = { email, nickname, provider: 'supabase', created_at: data.user?.created_at || new Date().toISOString() };
    setSession(user);
    return user;
  }

  const record = await idbGetUser(email);
  if (!record) throw new Error('该邮箱尚未注册，请先注册新账号');

  const candidate = await sha256Hex(`${record.salt}:${password}`);
  if (candidate !== record.password_hash) {
    throw new Error('密码错误，请重新输入');
  }

  record.last_login_at = new Date().toISOString();
  await idbPutUser(record);

  const user: AuthUser = {
    email: record.email,
    nickname: record.nickname,
    provider: 'local',
    created_at: record.created_at,
  };
  setSession(user);
  return user;
}

export async function changeLocalPassword(email: string, oldPassword: string, newPassword: string, newNickname?: string): Promise<AuthUser> {
  if (newPassword && newPassword.length < 6) throw new Error('新密码长度不能少于 6 位');
  const record = await idbGetUser(email);
  if (!record) throw new Error('账号不存在');
  const oldHash = await sha256Hex(`${record.salt}:${oldPassword}`);
  if (oldHash !== record.password_hash) throw new Error('当前密码验证失败');

  if (newPassword) {
    const salt = randomSalt();
    record.salt = salt;
    record.password_hash = await sha256Hex(`${salt}:${newPassword}`);
  }
  if (newNickname && newNickname.trim()) {
    record.nickname = newNickname.trim();
  }
  await idbPutUser(record);
  const updated: AuthUser = {
    email: record.email,
    nickname: record.nickname,
    provider: 'local',
    created_at: record.created_at,
  };
  setSession(updated);
  return updated;
}
