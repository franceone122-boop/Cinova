import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { formatBytes, formatCurrency, parsePlanFeatures } from '../lib/format';
import { StoragePlan } from '../types/vidora';
import { useAuth } from '../context/AuthContext';

export function PricingPage() {
  const { authUser } = useAuth();
  const [plans, setPlans] = useState<StoragePlan[]>([]);
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/plans')
      .then((r) => r.json())
      .then((d: { plans?: StoragePlan[] }) => {
        if (Array.isArray(d.plans)) setPlans(d.plans);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-[#050608] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-6 border-b border-white/[0.08] pb-10 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Cloud video storage that scales cleanly
            </h1>
            <p className="mt-3 text-base text-slate-400">
              Every plan includes encrypted cloud storage, HTTP Range streaming, and instant share links. Storage quotas activate only after verified server payment.
            </p>
          </div>

          <div className="inline-flex rounded-lg border border-white/10 bg-[#0B0E14] p-1 shrink-0">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                cycle === 'monthly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Monthly Billing
            </button>
            <button
              type="button"
              onClick={() => setCycle('yearly')}
              className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                cycle === 'yearly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Annual (2 Months Free)
            </button>
          </div>
        </div>

        {loading ? (
          <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3 lg:grid-cols-5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-96 animate-pulse rounded-xl border border-white/[0.08] bg-[#0B0E14]" />
            ))}
          </div>
        ) : (
          <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-5">
            {plans.map((plan) => {
              const price = cycle === 'yearly' ? plan.price_yearly : plan.price_monthly;
              const features = parsePlanFeatures(plan.features);
              const featured = plan.plan_id === 'plan_pro';
              return (
                <div
                  key={plan.plan_id}
                  className={`flex flex-col justify-between rounded-xl border p-6 ${
                    featured
                      ? 'border-blue-500/60 bg-[#0D1322]'
                      : 'border-white/[0.08] bg-[#0B0E14]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-semibold text-white">{plan.name}</h2>
                      <span className="font-mono text-xs font-semibold tabular-nums text-blue-400">
                        {formatBytes(plan.storage_bytes, 0)}
                      </span>
                    </div>
                    <p className="mt-1.5 min-h-[36px] text-xs leading-relaxed text-slate-400">
                      {plan.tagline}
                    </p>

                    <div className="mt-6 flex items-baseline gap-1">
                      <span className="font-display text-3xl font-bold tabular-nums text-white">
                        {formatCurrency(price, plan.currency)}
                      </span>
                      <span className="text-xs text-slate-400">
                        /{cycle === 'yearly' ? 'year' : 'month'}
                      </span>
                    </div>

                    <ul className="mt-6 space-y-2.5 border-t border-white/[0.08] pt-5 text-xs leading-relaxed text-slate-300">
                      {features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    to={authUser ? `/storage?select=${plan.plan_id}&cycle=${cycle}` : '/register'}
                    className={`mt-8 flex min-h-[42px] items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                      featured
                        ? 'bg-blue-600 text-white hover:bg-blue-500'
                        : 'border border-white/15 text-white hover:bg-white/5'
                    }`}
                  >
                    {price === 0 ? 'Start Free' : 'Select Plan'}
                  </Link>
                </div>
              );
            })}
          </div>
        )}

        {/* Comparison Table */}
        <div className="mt-16 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0E14]">
          <div className="border-b border-white/[0.08] px-6 py-4">
            <h2 className="font-display text-lg font-semibold text-white">Storage &amp; Capability Breakdown</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                  <th className="px-6 py-3.5 font-medium">Plan</th>
                  <th className="px-6 py-3.5 font-medium">Storage Quota</th>
                  <th className="px-6 py-3.5 font-medium">Monthly</th>
                  <th className="px-6 py-3.5 font-medium">Annual</th>
                  <th className="px-6 py-3.5 font-medium">Supported Gateways</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-slate-300">
                {plans.map((p) => (
                  <tr key={p.plan_id} className="hover:bg-white/[0.02]">
                    <td className="px-6 py-3.5 font-medium text-white">{p.name}</td>
                    <td className="px-6 py-3.5 font-mono tabular-nums text-blue-400">
                      {formatBytes(p.storage_bytes, 0)}
                    </td>
                    <td className="px-6 py-3.5 font-mono tabular-nums">
                      {formatCurrency(p.price_monthly, p.currency)}
                    </td>
                    <td className="px-6 py-3.5 font-mono tabular-nums">
                      {formatCurrency(p.price_yearly, p.currency)}
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-400">
                      {p.price_monthly === 0 ? 'No card required' : 'Stripe · Flutterwave · Mobile Money'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
