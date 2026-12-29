/**
 * Real Email Verification & Authentication Service powered by Supabase Auth.
 * - Real email signup with confirmation link + 6-digit/8-digit OTP verification support
 * - Resend confirmation email
 * - Email/password login (blocks unverified accounts until email is confirmed!)
 * - Forgot password / Email password recovery flow
 * - Syncs verified manager profile to public.profiles (RLS protected)
 */

import { createClient, SupabaseClient, User } from '@supabase/supabase-js';

export interface AuthUser {
  id: string;
  email: string;
  nickname: string;
  provider: 'supabase';
  email_verified: boolean;
  created_at: string;
}

export interface RegisterResult {
  needsVerification: boolean;
  email: string;
  user?: AuthUser;
}

// Public publishable Supabase client config (safe for frontend; RLS enforced in Postgres)
const _env: Record<string, any> = (import.meta as any).env || {};
const SUPABASE_URL =
  _env.VITE_SUPABASE_URL || 'https://jujklstvrglhclrnhngi.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  _env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_LHsqQbvUHx_IDgjnEAUVNA_WimS5Wc6';

export const supabase: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getRedirectUrl(): string {
  // Always point email confirmation / recovery links back to current deployed app root
  return `${window.location.origin}${window.location.pathname}`;
}

function mapSupabaseUser(u: User): AuthUser {
  const email = (u.email || '').toLowerCase();
  const nickname =
    (typeof u.user_metadata?.nickname === 'string' && u.user_metadata.nickname.trim()) ||
    email.split('@')[0] ||
    '主教练';
  return {
    id: u.id,
    email,
    nickname,
    provider: 'supabase',
    email_verified: Boolean(u.email_confirmed_at),
    created_at: u.created_at || new Date().toISOString(),
  };
}

function translateAuthError(msg: string): string {
  const m = (msg || '').toLowerCase();
  if (m.includes('email not confirmed')) return 'EMAIL_NOT_CONFIRMED';
  if (m.includes('invalid login credentials')) return '邮箱或密码错误，请检查后重试';
  if (m.includes('user already registered') || m.includes('already been registered')) {
    return '该邮箱已注册，请直接切换到「邮箱登录」（若尚未验证邮箱可点击重新发送验证邮件）';
  }
  if (m.includes('rate limit') || m.includes('too many requests') || m.includes('over_email_send_rate_limit')) {
    return '发送邮件过于频繁，请稍等 1 分钟后再试';
  }
  if (m.includes('token has expired') || m.includes('otp_expired') || m.includes('invalid')) {
    return '验证码无效或已过期，请检查或重新发送验证邮件';
  }
  if (m.includes('password should be at least')) return '密码长度至少需要 6 位';
  return msg || '认证服务请求失败，请稍后重试';
}

async function syncProfileRow(user: AuthUser): Promise<void> {
  try {
    await supabase.from('profiles').upsert(
      {
        user_id: user.id,
        email: user.email,
        nickname: user.nickname,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
  } catch {
    // Non-blocking profile sync
  }
}

export async function getActiveAuthUser(): Promise<AuthUser | null> {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.user) return null;
  const u = mapSupabaseUser(data.session.user);
  await syncProfileRow(u);
  return u;
}

export function subscribeAuthChanges(
  onUserChange: (user: AuthUser | null) => void,
  onPasswordRecovery: () => void
) {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      onPasswordRecovery();
    }
    if (session?.user) {
      const mapped = mapSupabaseUser(session.user);
      syncProfileRow(mapped);
      onUserChange(mapped);
    } else {
      onUserChange(null);
    }
  });
  return () => data.subscription.unsubscribe();
}

export async function registerWithEmail(
  emailRaw: string,
  password: string,
  nicknameRaw: string
): Promise<RegisterResult> {
  const email = emailRaw.trim().toLowerCase();
  const nickname = nicknameRaw.trim() || email.split('@')[0];

  if (!EMAIL_RE.test(email)) throw new Error('请输入有效的电子邮箱地址（如 name@example.com）');
  if (password.length < 6) throw new Error('密码长度不能少于 6 位');

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: getRedirectUrl(),
      data: { nickname },
    },
  });

  if (error) throw new Error(translateAuthError(error.message));

  // If identities is empty, Supabase obfuscated an existing confirmed user
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('该邮箱已注册，请直接切换到「邮箱登录」');
  }

  if (data.session?.user) {
    const mapped = mapSupabaseUser(data.session.user);
    await syncProfileRow(mapped);
    return { needsVerification: false, email, user: mapped };
  }

  // Standard Supabase behavior: verification email sent!
  return { needsVerification: true, email };
}

export async function verifySignupOtp(emailRaw: string, tokenRaw: string): Promise<AuthUser> {
  const email = emailRaw.trim().toLowerCase();
  const token = tokenRaw.trim();
  if (!token) throw new Error('请输入邮件中的验证码');

  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: 'signup',
  });
  if (error) throw new Error(translateAuthError(error.message));
  if (!data.user) throw new Error('验证未完成，请重试');
  const mapped = mapSupabaseUser(data.user);
  await syncProfileRow(mapped);
  return mapped;
}

export async function resendVerificationEmail(emailRaw: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('请输入有效的电子邮箱地址');
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: getRedirectUrl() },
  });
  if (error) throw new Error(translateAuthError(error.message));
}

export async function loginWithEmail(emailRaw: string, password: string): Promise<AuthUser> {
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('请输入有效的电子邮箱地址');
  if (!password) throw new Error('请输入登录密码');

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(translateAuthError(error.message));
  if (!data.user) throw new Error('登录失败，请重试');
  const mapped = mapSupabaseUser(data.user);
  await syncProfileRow(mapped);
  return mapped;
}

export async function sendPasswordResetEmail(emailRaw: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('请输入有效的电子邮箱地址');
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: getRedirectUrl(),
  });
  if (error) throw new Error(translateAuthError(error.message));
}

export async function updateAccountProfile(newNickname?: string, newPassword?: string): Promise<AuthUser> {
  if (newPassword && newPassword.length < 6) {
    throw new Error('新密码长度不能少于 6 位');
  }
  const payload: any = {};
  if (newPassword) payload.password = newPassword;
  if (newNickname && newNickname.trim()) payload.data = { nickname: newNickname.trim() };

  const { data, error } = await supabase.auth.updateUser(payload);
  if (error) throw new Error(translateAuthError(error.message));
  if (!data.user) throw new Error('更新失败');
  const mapped = mapSupabaseUser(data.user);
  await syncProfileRow(mapped);
  return mapped;
}

export async function logoutUser(): Promise<void> {
  localStorage.removeItem('fm_active_save');
  await supabase.auth.signOut();
}
