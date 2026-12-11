import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Crown, Loader2, Mail, ShieldCheck, Wallet } from 'lucide-react';
import { Footer } from '../components/Footer';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getAppwriteServices } from '../lib/appwrite';
import { formatDate, formatRwf, isVipActive } from '../lib/format';

export function ProfilePage() {
  const { authUser, profile, refreshProfile, sendVerificationEmail } = useAuth();
  const [name, setName] = useState(profile?.name || authUser?.name || '');
  const [savingName, setSavingName] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const vipOk = isVipActive(profile?.vip_expires_at);

  async function handleSaveName(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setSavingName(true);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      });
      await refreshProfile();
      setNotice({ type: 'ok', text: 'Amazina yawe yahinduwe neza.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Guhindura ntibyakunze.' });
    } finally {
      setSavingName(false);
    }
  }

  async function handleSendVerification() {
    setNotice(null);
    setVerifyingEmail(true);
    try {
      await sendVerificationEmail();
      setNotice({ type: 'ok', text: 'Ibaruwa yo kwemeza imeyili yoherejwe.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Kohereza ntibyakunze.' });
    } finally {
      setVerifyingEmail(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (newPassword.length < 8) {
      setNotice({ type: 'err', text: "Ijambo ry'ibanga rishya rigomba kugira inyuguti nibura 8." });
      return;
    }
    setSavingPass(true);
    try {
      const { account } = getAppwriteServices();
      if (!account) throw new Error('Serivisi ntiboneka.');
      await account.updatePassword({ password: newPassword, oldPassword: currentPassword });
      setCurrentPassword('');
      setNewPassword('');
      setNotice({ type: 'ok', text: "Ijambo ry'ibanga ryahinduwe neza." });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Guhindura ntibyakunze.' });
    } finally {
      setSavingPass(false);
    }
  }

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div>
            <h1 className="font-display text-2xl font-extrabold uppercase tracking-tight text-white">
              KONTI YANJYE
            </h1>
            <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
              CUNGA AMAKURU YAWE NA VIP STATUS
            </p>
          </div>
          {profile?.role === 'admin' && (
            <Link
              to="/admin"
              className="rounded-xl bg-[#FF5C00] px-4 py-2 text-xs font-extrabold uppercase text-black"
            >
              Admin Dashboard
            </Link>
          )}
        </div>

        {notice && (
          <div
            className={`rounded-xl border p-4 text-sm ${
              notice.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                : 'border-red-500/30 bg-red-950/30 text-red-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Wallet & VIP Quick Summary */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                WALLET BALANCE
              </span>
              <Wallet className="h-4 w-4 text-[#FF5C00]" />
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-white">
              {formatRwf(profile?.wallet_balance || 0)}
            </p>
            <Link to="/wallet" className="mt-3 inline-block text-xs font-bold text-[#FF5C00] hover:underline">
              Ongeramo Amafaranga →
            </Link>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                VIP STATUS
              </span>
              <Crown className="h-4 w-4 text-[#FF5C00]" />
            </div>
            <p className="mt-2 font-display text-lg font-extrabold text-white">
              {vipOk ? `${profile?.vip_plan_name || 'VIP'} (Active)` : 'Free Account'}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {vipOk && profile?.vip_expires_at
                ? `Izarangira: ${formatDate(profile.vip_expires_at)}`
                : 'Nta VIP ufite ubu'}
            </p>
            <Link to="/vip" className="mt-2 inline-block text-xs font-bold text-[#FF5C00] hover:underline">
              Reba VIP Plans →
            </Link>
          </div>
        </section>

        {/* Identity Card */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Amakuru ya Konti</h2>
              <p className="mt-1 text-xs text-slate-400">
                Umunyamuryango kuva {formatDate(profile?.created_at || authUser?.$createdAt || '')} · Receiver Code:{' '}
                <span className="font-mono font-bold text-white">{profile?.receiver_code || '627788'}</span>
              </p>
            </div>

            {authUser?.emailVerification ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                <span>Imeyili Yemejwe</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={verifyingEmail}
                onClick={handleSendVerification}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#FF5C00]/40 px-3 py-1.5 text-xs font-bold text-[#FF5C00] hover:bg-[#FF5C00]/10"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>{verifyingEmail ? 'Birimo koherezwa...' : 'Emeza Imeyili'}</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSaveName} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-300">Amazina</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white focus:border-[#FF5C00] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300">Imeyili</label>
                <input
                  type="email"
                  disabled
                  value={profile?.email || authUser?.email || ''}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-black/60 px-3.5 py-2.5 text-sm text-slate-400"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingName}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#FF5C00] px-5 py-2 text-xs font-extrabold uppercase text-black hover:bg-[#FF7020] disabled:opacity-60"
            >
              {savingName && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Bika Amazina</span>
            </button>
          </form>
        </section>

        {/* Change Password */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#FF5C00]" />
            <h2 className="font-display text-lg font-bold text-white">Hindura Ijambo ry&apos;ibanga</h2>
          </div>

          <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-300">Ijambo rya kera</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white focus:border-[#FF5C00] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300">Ijambo rishya</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white focus:border-[#FF5C00] focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPass}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 px-5 py-2 text-xs font-bold uppercase text-white hover:bg-white/5 disabled:opacity-60"
            >
              {savingPass && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Emeza Ijambo Rishya</span>
            </button>
          </form>
        </section>
      </main>
      <Footer />
    </div>
  );
}
