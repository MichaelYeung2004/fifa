import React, { useState } from 'react';
import { Trophy, Mail, Lock, User, ArrowRight, ShieldCheck, Globe, Sparkles, AlertCircle } from 'lucide-react';
import { AuthUser, IS_CLOUD_AUTH, loginWithEmail, registerWithEmail } from '../engine/authStore';

interface Props {
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthView: React.FC<Props> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (mode === 'register' && password !== confirmPwd) {
      setError('两次输入的密码不一致');
      return;
    }
    setLoading(true);
    try {
      const user =
        mode === 'register'
          ? await registerWithEmail(email, password, nickname)
          : await loginWithEmail(email, password);
      onAuthenticated(user);
    } catch (err: any) {
      setError(err.message || '操作失败，请重试');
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
                <span>历史青训时间线、动态转会与租借系统、全联盟动态俱乐部财政</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-200 shrink-0 mt-0.5" />
                <span>独立邮箱账号存档隔离，支持多生涯管理与 JSON 备份导出</span>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-white/15 text-[11px] text-emerald-100/80">
            {IS_CLOUD_AUTH ? '☁️ 已启用云端邮箱认证' : '🔐 密码采用 Web Crypto SHA-256 加盐加密存储在本地安全库'}
          </div>
        </div>

        {/* Right Email Auth Form */}
        <div className="md:col-span-7 p-7 sm:p-9 flex flex-col justify-center">
          <div className="mb-6">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 mb-5">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); }}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                邮箱登录
              </button>
              <button
                type="button"
                onClick={() => { setMode('register'); setError(''); }}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mode === 'register' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                邮箱注册
              </button>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900">
              {mode === 'register' ? '创建主教练邮箱账号' : '欢迎回到教练席'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {mode === 'register'
                ? '使用邮箱注册专属教练档案，你的执教生涯与历史存档将独立保存。'
                : '输入已注册的邮箱与密码，继续你的执教征程。'}
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">密码（至少 6 位）</label>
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

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold text-sm shadow-sm transition flex items-center justify-center gap-2 cursor-pointer mt-2"
            >
              <span>{loading ? '处理中...' : mode === 'register' ? '立即邮箱注册并进入游戏' : '登录教练账号'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-5 text-center text-xs text-slate-500">
            {mode === 'register' ? (
              <>
                已有邮箱账号？{' '}
                <button type="button" onClick={() => { setMode('login'); setError(''); }} className="text-emerald-700 font-bold hover:underline cursor-pointer">
                  直接登录
                </button>
              </>
            ) : (
              <>
                还没有账号？{' '}
                <button type="button" onClick={() => { setMode('register'); setError(''); }} className="text-emerald-700 font-bold hover:underline cursor-pointer">
                  立即用邮箱注册
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
