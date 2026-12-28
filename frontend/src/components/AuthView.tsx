import React, { useEffect, useState } from 'react';
import {
  Trophy, Mail, Lock, User, ArrowRight, ShieldCheck, Globe, Sparkles,
  AlertCircle, CheckCircle2, RefreshCw, KeyRound, MailCheck
} from 'lucide-react';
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
  const [mode, setMode] = useState<'login' | 'register' | 'verify' | 'forgot'>('register');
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
          setInfoMsg(`验证邮件已发送至 ${res.email}，请查收收件箱（或垃圾邮件箱）完成邮箱验证！`);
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
        setInfoMsg(`密码重置邮件已发送至 ${email.trim().toLowerCase()}，请点击邮件中的链接重置密码！`);
      }
    } catch (err: any) {
      if (err.message === 'EMAIL_NOT_CONFIRMED') {
        setUnconfirmedEmail(email.trim().toLowerCase());
        setError('该邮箱尚未完成验证！请先打开收件箱点击确认链接，或点击下方按钮重新发送验证邮件。');
      } else {
        setError(err.message || '操作失败，请重试');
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
      setInfoMsg(`已重新发送验证邮件至 ${em}，请注意查收！`);
    } catch (err: any) {
      setError(err.message || '重发失败，请稍后再试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-4xl w-full bg-white rounded-3xl border border-slate-200 shadow-lg overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Left Feature Showcase Panel */}
        <div className="md:col-span-5 bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-800 text-white p-7 sm:p-8 flex flex-col justify-between">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/20 flex items-center justify-center">
                <Trophy className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight">PitchChronicle</h1>
                <p className="text-xs text-emerald-100">历史足球经理 · 2010–2026</p>
              </div>
            </div>

            <p className="text-sm text-emerald-50 leading-relaxed">
              穿越 2010 年至今的任意足坛年代，执掌五大联赛任意俱乐部。从当年真实青训营起步，打造属于你的绿茵王朝！
            </p>

            <div className="space-y-3 pt-2 text-xs text-emerald-50">
              <div className="flex items-start gap-2.5">
                <Globe className="w-4 h-4 text-emerald-200 shrink-0 mt-0.5" />
                <span>86,651 名真实球员 + 五大联赛及欧冠/欧联/欧协联完整赛制</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-emerald-200 shrink-0 mt-0.5" />
                <span>历史青训时间线、转会与租借系统、全联盟动态俱乐部财政</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-200 shrink-0 mt-0.5" />
                <span>Supabase 真实邮箱验证认证，保障账号安全与独立存档</span>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-white/15 text-[11px] text-emerald-100/85">
            ✉️ 已接入真实云端邮件验证（注册后需验证邮箱方可登录）
          </div>
        </div>

        {/* Right Email Auth Form */}
        <div className="md:col-span-7 p-7 sm:p-9 flex flex-col justify-center">
          {(mode === 'login' || mode === 'register') && (
            <div className="mb-6">
              <div className="inline-flex p-1 rounded-xl bg-slate-100 mb-5">
                <button
                  type="button"
                  onClick={() => { setMode('login'); setError(''); setInfoMsg(''); }}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  邮箱登录
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('register'); setError(''); setInfoMsg(''); }}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    mode === 'register' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  邮箱注册
                </button>
              </div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {mode === 'register' ? '注册主教练账号（需邮箱验证）' : '欢迎回到教练席'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {mode === 'register'
                  ? '提交后系统将向你的邮箱发送真实验证邮件，完成验证即可登录游玩。'
                  : '使用已验证的电子邮箱与密码登录。'}
              </p>
            </div>
          )}

          {mode === 'verify' && (
            <div className="mb-5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mb-3">
                <MailCheck className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-extrabold text-slate-900">请查收验证邮件</h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                我们已向 <strong className="text-slate-800">{email}</strong> 发送了真实确认邮件：
                <br />• 方式 1：直接点击邮件中的 <strong>Confirm your mail</strong> 链接，验证后即可登录。
                <br />• 方式 2：若邮件中包含数字验证码，也可直接在下方输入完成验证。
              </p>
            </div>
          )}

          {mode === 'forgot' && (
            <div className="mb-5">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mb-3">
                <KeyRound className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-extrabold text-slate-900">通过邮箱重置密码</h2>
              <p className="text-xs text-slate-500 mt-1">输入你注册时使用的电子邮箱，我们将发送密码重置链接。</p>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {unconfirmedEmail && (
                <div className="flex items-center gap-2 pl-6">
                  <button
                    type="button"
                    disabled={cooldown > 0 || loading}
                    onClick={() => handleResend(unconfirmedEmail)}
                    className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    {cooldown > 0 ? `重新发送 (${cooldown}s)` : '重新发送验证邮件'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMode('verify'); setError(''); }}
                    className="text-[11px] font-semibold text-rose-800 underline cursor-pointer"
                  >
                    输入邮箱验证码
                  </button>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode !== 'verify' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">电子邮箱</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="manager@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">主教练昵称</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="例如：弗格森 / 瓜迪奥拉"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'register') && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">密码（至少 6 位）</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => { setMode('forgot'); setError(''); setInfoMsg(''); }}
                      className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      忘记密码？
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="请输入密码"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">确认密码</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPwd}
                    onChange={(e) => setConfirmPwd(e.target.value)}
                    placeholder="再次输入密码"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                  />
                </div>
              </div>
            )}

            {mode === 'verify' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">邮箱验证码（可选，如已点击邮件确认链接可直接点下方登录）</label>
                <input
                  type="text"
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="输入邮件中的 6-8 位数字验证码"
                  className="w-full px-4 py-2.5 text-sm font-mono tracking-widest rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              <span>
                {loading
                  ? '处理中...'
                  : mode === 'register'
                  ? '发送验证邮件并注册'
                  : mode === 'login'
                  ? '登录教练账号'
                  : mode === 'verify'
                  ? '提交验证码完成验证'
                  : '发送密码重置邮件'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {mode === 'verify' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => handleResend()}
                className="text-slate-600 hover:text-emerald-700 disabled:text-slate-400 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {cooldown > 0 ? `重新发送 (${cooldown}s)` : '没收到？重新发送验证邮件'}
              </button>
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); setInfoMsg('已点击邮件确认链接后，输入邮箱和密码即可登录。'); }}
                className="text-emerald-700 font-bold hover:underline cursor-pointer"
              >
                我已点击确认链接，去登录 →
              </button>
            </div>
          )}

          {mode === 'forgot' && (
            <div className="mt-5 text-center text-xs">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); setInfoMsg(''); }}
                className="text-emerald-700 font-bold hover:underline cursor-pointer"
              >
                ← 返回邮箱登录
              </button>
            </div>
          )}

          {(mode === 'login' || mode === 'register') && (
            <div className="mt-5 text-center text-xs text-slate-500">
              {mode === 'register' ? (
                <>
                  已有邮箱账号？{' '}
                  <button type="button" onClick={() => { setMode('login'); setError(''); setInfoMsg(''); }} className="text-emerald-700 font-bold hover:underline cursor-pointer">
                    直接登录
                  </button>
                </>
              ) : (
                <>
                  还没有账号？{' '}
                  <button type="button" onClick={() => { setMode('register'); setError(''); setInfoMsg(''); }} className="text-emerald-700 font-bold hover:underline cursor-pointer">
                    立即用邮箱注册
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
