import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Crown, Loader2, Star, Wallet } from 'lucide-react';
import { Footer } from '../components/Footer';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import { formatDate, formatRwf, isVipActive, parsePlanFeatures } from '../lib/format';
import { VipPlanDoc } from '../types/vidora';

export function VipPlansPage() {
  const { authUser, profile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<VipPlanDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [subscribingId, setSubscribingId] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/vip/plans')
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (res?.plans) setPlans(res.plans);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const vipActive = isVipActive(profile?.vip_expires_at);

  async function handleSubscribe(plan: VipPlanDoc) {
    if (!authUser) {
      navigate('/login');
      return;
    }
    setNotice(null);
    setSubscribingId(plan.plan_id);
    try {
      await apiFetch('/api/vip/subscribe', {
        method: 'POST',
        body: JSON.stringify({ planId: plan.plan_id }),
      });
      await refreshProfile();
      setNotice({
        type: 'ok',
        text: `VIP Plan "${plan.name}" yatangiye neza! Ubu wareba filime na series zose za VIP.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kugura VIP plan ntibyakunze.',
      });
    } finally {
      setSubscribingId('');
    }
  }

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-8">
          <div>
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#FF5C00]/30 bg-[#FF5C00]/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#FF5C00]">
              <Star className="h-3.5 w-3.5 fill-current" />
              <span>RWACINEMA VIP</span>
            </div>
            <h1 className="mt-3 font-display text-3xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
              HITAMO VIP PLAN YAWE
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-400">
              Ishyura ukoresheje amafaranga ari kuri Wallet yawe (MTN MoMo cyangwa Airtel Money) uhite ubona filime na series zose zisobanuwe mu mashusho ya HD.
            </p>
          </div>

          {authUser && (
            <div className="rounded-xl border border-white/10 bg-[#0A0B0F] px-4 py-3 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                WALLET BALANCE
              </p>
              <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-white">
                {formatRwf(profile?.wallet_balance || 0)}
              </p>
              <Link
                to="/wallet"
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#FF5C00] hover:underline"
              >
                <Wallet className="h-3 w-3" />
                <span>Ongeramo Amafaranga</span>
              </Link>
            </div>
          )}
        </div>

        {vipActive && profile?.vip_expires_at && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-4 text-sm text-emerald-200">
            <div className="flex items-center gap-2.5">
              <Crown className="h-5 w-5 text-[#FF5C00]" />
              <span>
                Konti yawe ifite VIP (<strong>{profile.vip_plan_name || 'VIP'}</strong>) kugeza ku ya{' '}
                <strong>{formatDate(profile.vip_expires_at)}</strong>.
              </span>
            </div>
          </div>
        )}

        {notice && (
          <div
            className={`mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm ${
              notice.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                : 'border-red-500/30 bg-red-950/30 text-red-200'
            }`}
          >
            <span>{notice.text}</span>
            {notice.type === 'err' && (
              <Link
                to="/wallet"
                className="rounded-lg bg-[#FF5C00] px-3.5 py-1.5 text-xs font-extrabold uppercase text-black"
              >
                Jya kuri Wallet
              </Link>
            )}
          </div>
        )}

        {loading ? (
          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-72 animate-pulse rounded-2xl border border-white/[0.08] bg-[#0A0B0F]"
              />
            ))}
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan, idx) => {
              const features = parsePlanFeatures(plan.features);
              const featured = idx === 2 || plan.plan_id === 'vip_monthly';
              const busy = subscribingId === plan.plan_id;

              return (
                <div
                  key={plan.plan_id}
                  className={`flex flex-col justify-between rounded-2xl border p-6 transition-transform hover:-translate-y-1 ${
                    featured
                      ? 'border-[#FF5C00] bg-gradient-to-b from-[#170C05] to-[#08090D]'
                      : 'border-white/[0.08] bg-[#08090D]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-extrabold text-white">{plan.name}</h2>
                      {featured && (
                        <span className="rounded bg-[#FF5C00] px-2 py-0.5 text-[10px] font-extrabold uppercase text-black">
                          IKUNZWE
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">{plan.tagline}</p>

                    <div className="mt-5 border-y border-white/[0.08] py-4">
                      <span className="font-display text-3xl font-extrabold tabular-nums text-white">
                        {Number(plan.price_rwf).toLocaleString('en-US')}
                      </span>
                      <span className="ml-1.5 text-xs font-bold text-[#FF5C00]">RWF</span>
                      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Iminsi {plan.duration_days}
                      </p>
                    </div>

                    <ul className="mt-4 space-y-2.5 text-xs text-slate-300">
                      {features.map((f) => (
                        <li key={f} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF5C00]" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSubscribe(plan)}
                    className={`mt-6 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-xs font-extrabold uppercase tracking-wider transition-colors ${
                      featured
                        ? 'bg-[#FF5C00] text-black hover:bg-[#FF7020]'
                        : 'border border-white/15 bg-black text-white hover:border-[#FF5C00] hover:text-[#FF5C00]'
                    } disabled:opacity-60`}
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{authUser ? 'Gura na Wallet' : 'Injira Ugure'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
