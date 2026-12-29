import React, { useEffect, useState } from 'react';
import { Mail, Lock, User, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import {
  AuthUser,
  loginWithEmail,
  registerWithEmail,
  resendVerificationEmail,
  sendPasswordResetEmail,
  verifySignupOtp,
} from '../engine/authStore';

interface Props {
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthView: React.FC<Props> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register' | 'verify' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [unconfirmedEmail, setUnconfirmedEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setUnconfirmedEmail('');

    if (mode === 'register' && password !== confirmPwd) {
      setError('两次输入的密码不一致');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await registerWithEmail(email, password, nickname);
        if (res.needsVerification) {
          setEmail(res.email);
          setMode('verify');
          setCooldown(60);
          setInfoMsg(`验证邮件已发送至 ${res.email}，请打开收件箱点击确认链接或输入 6 位验证码。`);
        } else if (res.user) {
          onAuthenticated(res.user);
        }
      } else if (mode === 'login') {
        const user = await loginWithEmail(email, password);
        onAuthenticated(user);
      } else if (mode === 'verify') {
        const user = await verifySignupOtp(email, otpCode);
        onAuthenticated(user);
      } else if (mode === 'forgot') {
        await sendPasswordResetEmail(email);
        setCooldown(60);
        setInfoMsg(`密码重置链接已发送至 ${email.trim().toLowerCase()}。`);
      }
    } catch (err: any) {
      if (err.message === 'EMAIL_NOT_CONFIRMED') {
        setUnconfirmedEmail(email.trim().toLowerCase());
        setError('该邮箱尚未验证，请先点击收件箱中的确认链接，或重发验证邮件。');
      } else {
        setError(err.message || '请求失败，请重试');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async (targetEmail?: string) => {
    const em = (targetEmail || email).trim().toLowerCase();
    if (!em || cooldown > 0) return;
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      await resendVerificationEmail(em);
      setCooldown(60);
      setInfoMsg(`已重新发送验证邮件至 ${em}`);
    } catch (err: any) {
      setError(err.message || '发送失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F5] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        {/* Crisp Daylight Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-600 text-white font-black text-xl font-display tracking-tight mb-3 shadow-xs">
            FC
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">绿茵纪元 · 足球经理</h1>
          <p className="text-xs text-slate-500 mt-1">2010–2026 五大联赛真实历史数据库 · 86,651 名球员</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 border-t-[3px] border-t-emerald-600 p-6 shadow-sm">
          {(mode === 'login' || mode === 'register') && (
            <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 mb-5">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); setInfoMsg(''); }}
                className={`py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                }`}
              >
                登录
              </button>
              <button
                type="button"
                onClick={() => { setMode('register'); setError(''); setInfoMsg(''); }}
                className={`py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                }`}
              >
                邮箱注册
              </button>
            </div>
          )}

          {mode === 'verify' && (
            <div className="mb-4">
              <h2 className="text-base font-bold text-slate-900">验证邮箱</h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                已发信至 <strong className="text-slate-800">{email}</strong>。请点击邮件中的确认链接，或输入 6 位验证码：
              </p>
            </div>
          )}

          {mode === 'forgot' && (
            <div className="mb-4">
              <h2 className="text-base font-bold text-slate-900">重置密码</h2>
              <p className="text-xs text-slate-500 mt-1">输入注册邮箱以接收密码重置链接。</p>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-lg bg-green-50 border border-green-200 text-green-800 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {unconfirmedEmail && (
                <div className="flex items-center gap-3 pl-6">
                  <button
                    type="button"
                    disabled={cooldown > 0 || loading}
                    onClick={() => handleResend(unconfirmedEmail)}
                    className="px-2.5 py-1 rounded bg-red-600 text-white text-[11px] font-medium cursor-pointer disabled:opacity-50"
                  >
                    {cooldown > 0 ? `${cooldown}秒后可重发` : '重发验证邮件'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('verify'); setError(''); }}
                    className="text-[11px] font-semibold text-red-800 underline cursor-pointer"
                  >
                    输入验证码
                  </button>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode !== 'verify' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">电子邮箱</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-green-700"
                  />
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">主教练名称</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="输入教练称呼"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-green-700"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'register') && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">密码</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => { setMode('forgot'); setError(''); setInfoMsg(''); }}
                      className="text-[11px] text-slate-500 hover:text-green-700 cursor-pointer"
                    >
                      忘记密码？
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="至少 6 位"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-green-700"
                  />
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">确认密码</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPwd}
                    onChange={(e) => setConfirmPwd(e.target.value)}
                    placeholder="再次输入密码"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-green-700"
                  />
                </div>
              </div>
            )}

            {mode === 'verify' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">6 位验证码</label>
                <input
                  type="text"
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="输入邮件中的验证码"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest rounded-lg border border-slate-200 focus:outline-none focus:border-green-700"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-green-700 hover:bg-green-800 disabled:bg-slate-300 text-white font-semibold text-sm transition cursor-pointer mt-1"
            >
              {loading
                ? '处理中...'
                : mode === 'register'
                ? '发送验证邮件'
                : mode === 'login'
                ? '登录'
                : mode === 'verify'
                ? '验证并进入'
                : '发送重置邮件'}
            </button>
          </form>

          {mode === 'verify' && (
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => handleResend()}
                className="text-slate-500 hover:text-slate-900 disabled:opacity-50 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {cooldown > 0 ? `${cooldown}s 后重发` : '重发邮件'}
              </button>
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); setInfoMsg('已点击邮件确认链接？请直接登录。'); }}
                className="text-green-700 font-semibold cursor-pointer"
              >
                已验证，去登录
              </button>
            </div>
          )}

          {mode === 'forgot' && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); setInfoMsg(''); }}
                className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                返回登录
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
