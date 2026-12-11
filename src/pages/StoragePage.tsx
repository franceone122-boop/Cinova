import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import {
  formatBytes,
  formatCurrency,
  formatDate,
  formatDateTime,
  parsePlanFeatures,
} from '../lib/format';
import { PaymentDoc, StoragePlan, SubscriptionDoc } from '../types/vidora';

interface BillingHistoryResponse {
  subscriptions: SubscriptionDoc[];
  payments: PaymentDoc[];
}

export function StoragePage() {
  const { config, profile, refreshProfile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [plans, setPlans] = useState<StoragePlan[]>([]);
  const [history, setHistory] = useState<BillingHistoryResponse>({
    subscriptions: [],
    payments: [],
  });
  const [loading, setLoading] = useState(true);
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>(
    searchParams.get('cycle') === 'yearly' ? 'yearly' : 'monthly'
  );

  // Checkout Modal State
  const [selectedPlan, setSelectedPlan] = useState<StoragePlan | null>(null);
  const [provider, setProvider] = useState<'stripe' | 'flutterwave' | 'mobile_money'>('stripe');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [submittingCheckout, setSubmittingCheckout] = useState(false);

  // Pending MoMo polling or URL verification
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err' | 'info'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [plansRes, billingRes] = await Promise.all([
        fetch('/api/plans').then((r) => r.json() as Promise<{ plans: StoragePlan[] }>),
        config?.configured && config?.schemaReady
          ? apiFetch<BillingHistoryResponse>('/api/billing/history')
          : Promise.resolve({ subscriptions: [], payments: [] }),
      ]);
      setPlans(plansRes.plans || []);
      setHistory(billingRes);

      const preselectId = searchParams.get('select');
      if (preselectId && plansRes.plans) {
        const found = plansRes.plans.find((p) => p.plan_id === preselectId);
        if (found && found.price_monthly > 0) setSelectedPlan(found);
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load storage billing data.',
      });
    } finally {
      setLoading(false);
    }
  }, [config, searchParams]);

  useEffect(() => {
    if (config) void loadData();
  }, [config, loadData]);

  // Verify redirect return from Stripe or Flutterwave
  useEffect(() => {
    const paymentId = searchParams.get('payment_id');
    const sessionId = searchParams.get('session_id');
    const txId = searchParams.get('transaction_id');
    const cancelled = searchParams.get('cancelled');

    if (cancelled) {
      setBanner({ type: 'info', text: 'Checkout was cancelled before payment.' });
      setSearchParams({}, { replace: true });
      return;
    }

    if (paymentId && config?.configured) {
      setVerifyingPaymentId(paymentId);
      apiFetch<{ status: string; message: string }>('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          paymentId,
          sessionId: sessionId || undefined,
          transactionId: txId || undefined,
        }),
      })
        .then(async (res) => {
          setBanner({
            type: res.status === 'completed' ? 'ok' : res.status === 'failed' ? 'err' : 'info',
            text: res.message,
          });
          await Promise.all([refreshProfile(), loadData()]);
        })
        .catch((err) => {
          setBanner({
            type: 'err',
            text: err instanceof Error ? err.message : 'Payment verification failed.',
          });
        })
        .finally(() => {
          setVerifyingPaymentId(null);
          setSearchParams({}, { replace: true });
        });
    }
  }, [searchParams, config, refreshProfile, loadData, setSearchParams]);

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan) return;
    setBanner(null);
    setSubmittingCheckout(true);

    try {
      const res = await apiFetch<{
        paymentId: string;
        provider: string;
        checkoutUrl?: string;
        requiresPolling?: boolean;
      }>('/api/payments/initiate', {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPlan.plan_id,
          billingCycle: cycle,
          provider,
          phoneNumber: provider === 'mobile_money' ? phoneNumber : undefined,
        }),
      });

      if (res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
        return;
      }

      if (res.requiresPolling) {
        setSelectedPlan(null);
        setVerifyingPaymentId(res.paymentId);
        setBanner({
          type: 'info',
          text: 'Mobile Money prompt sent to your handset. Approve the payment, then click Verify Status.',
        });
        await loadData();
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to start checkout.',
      });
    } finally {
      setSubmittingCheckout(false);
    }
  }

  async function handleVerifyManual(paymentId: string) {
    setVerifyingPaymentId(paymentId);
    try {
      const res = await apiFetch<{ status: string; message: string }>('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify({ paymentId }),
      });
      setBanner({
        type: res.status === 'completed' ? 'ok' : res.status === 'failed' ? 'err' : 'info',
        text: res.message,
      });
      await Promise.all([refreshProfile(), loadData()]);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to verify payment.',
      });
    } finally {
      setVerifyingPaymentId(null);
    }
  }

  const activeSub = history.subscriptions.find((s) => s.status === 'active');
  const storageUsed = Number(profile?.storage_used || 0);
  const storageLimit = Math.max(1, Number(profile?.storage_limit || 2 * 1024 * 1024 * 1024));
  const usedPct = Math.min(100, Math.round((storageUsed / storageLimit) * 100));

  return (
    <AppShell title="Storage & Billing" breadcrumb="Workspace / Storage Marketplace">
      <div className="space-y-8">
        {banner && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm ${
              banner.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                : banner.type === 'err'
                ? 'border-red-500/30 bg-red-950/30 text-red-200'
                : 'border-blue-500/30 bg-blue-950/30 text-blue-200'
            }`}
          >
            {banner.type === 'ok' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        {/* Current Plan & Quota */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#0B0E14] p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs text-slate-400">Active Storage Allocation</p>
              <h2 className="mt-1 font-display text-2xl font-bold text-white">
                {profile?.plan_name || 'Free'} Plan · {formatBytes(storageLimit, 0)}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {activeSub
                  ? `Active via ${activeSub.provider} · Expires ${formatDate(activeSub.expires_at)}`
                  : 'Free base allocation · Upgrade anytime to expand video capacity'}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="font-mono text-sm font-semibold tabular-nums text-white">
                {formatBytes(storageUsed)} / {formatBytes(storageLimit)}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-slate-400">{usedPct}% utilized</p>
            </div>
          </div>

          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-blue-500 transition-all"
              style={{ width: `${usedPct}%` }}
            />
          </div>
        </section>

        {/* Storage Packages Marketplace */}
        <section className="space-y-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-xl font-semibold text-white">
                Upgrade or Renew Storage
              </h2>
              <p className="text-xs text-slate-400">
                Storage quotas update immediately once the server verifies payment completion.
              </p>
            </div>

            <div className="inline-flex rounded-lg border border-white/10 bg-[#0B0E14] p-1 shrink-0">
              <button
                type="button"
                onClick={() => setCycle('monthly')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                  cycle === 'monthly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setCycle('yearly')}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                  cycle === 'yearly' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Yearly
              </button>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-72 animate-pulse rounded-xl border border-white/[0.08] bg-[#0B0E14]" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
              {plans.map((plan) => {
                const price = cycle === 'yearly' ? plan.price_yearly : plan.price_monthly;
                const isCurrent = profile?.plan_id === plan.plan_id;
                const features = parsePlanFeatures(plan.features);
                return (
                  <div
                    key={plan.plan_id}
                    className={`flex flex-col justify-between rounded-xl border p-5 ${
                      isCurrent
                        ? 'border-blue-500/60 bg-[#0D1322]'
                        : 'border-white/[0.08] bg-[#0B0E14]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-base font-semibold text-white">{plan.name}</h3>
                        <span className="font-mono text-xs tabular-nums text-blue-400">
                          {formatBytes(plan.storage_bytes, 0)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{plan.tagline}</p>

                      <div className="mt-4 flex items-baseline gap-1">
                        <span className="font-display text-2xl font-bold tabular-nums text-white">
                          {formatCurrency(price, plan.currency)}
                        </span>
                        <span className="text-xs text-slate-400">/{cycle === 'yearly' ? 'yr' : 'mo'}</span>
                      </div>

                      <ul className="mt-4 space-y-2 border-t border-white/[0.08] pt-4 text-xs text-slate-300">
                        {features.slice(0, 3).map((feat, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-400" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {price === 0 ? (
                      <div className="mt-5 py-2 text-center text-xs font-medium text-slate-500">
                        {isCurrent ? 'Current Base Plan' : 'Included Free Tier'}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedPlan(plan)}
                        className="mt-5 flex min-h-[40px] w-full items-center justify-center rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        {isCurrent ? 'Renew Plan' : 'Purchase Storage'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Payment History Table */}
        <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0B0E14]">
          <div className="border-b border-white/[0.08] px-6 py-4">
            <h2 className="font-display text-lg font-semibold text-white">Payment History</h2>
          </div>

          {history.payments.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-400">
              No storage purchases recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400">
                    <th className="px-6 py-3 font-medium">Date</th>
                    <th className="px-6 py-3 font-medium">Plan</th>
                    <th className="px-6 py-3 font-medium">Provider</th>
                    <th className="px-6 py-3 font-medium">Amount</th>
                    <th className="px-6 py-3 font-medium">Status</th>
                    <th className="px-6 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs text-slate-300">
                  {history.payments.map((pay) => (
                    <tr key={pay.$id} className="hover:bg-white/[0.02]">
                      <td className="px-6 py-3.5 font-mono tabular-nums text-slate-400">
                        {formatDateTime(pay.created_at)}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-white">
                        {pay.plan_name} ({pay.billing_cycle})
                      </td>
                      <td className="px-6 py-3.5 capitalize">{pay.provider.replace('_', ' ')}</td>
                      <td className="px-6 py-3.5 font-mono tabular-nums text-white">
                        {formatCurrency(pay.amount, pay.currency)}
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`font-medium capitalize ${
                            pay.status === 'completed'
                              ? 'text-emerald-400'
                              : pay.status === 'failed'
                              ? 'text-red-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {pay.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        {pay.status === 'pending' && (
                          <button
                            type="button"
                            disabled={verifyingPaymentId === pay.payment_id}
                            onClick={() => handleVerifyManual(pay.payment_id)}
                            className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-xs font-medium text-blue-300 hover:bg-white/5"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${
                                verifyingPaymentId === pay.payment_id ? 'animate-spin' : ''
                              }`}
                            />
                            <span>Verify</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Checkout Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0B0E14] p-6">
            <h2 className="font-display text-xl font-bold text-white">
              Checkout · {selectedPlan.name} ({formatBytes(selectedPlan.storage_bytes, 0)})
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {formatCurrency(
                cycle === 'yearly' ? selectedPlan.price_yearly : selectedPlan.price_monthly,
                selectedPlan.currency
              )}{' '}
              / {cycle === 'yearly' ? 'year' : 'month'}
            </p>

            <form onSubmit={handleCheckout} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Select Payment Provider
                </label>
                <div className="mt-2 grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setProvider('stripe')}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left text-sm ${
                      provider === 'stripe'
                        ? 'border-blue-500 bg-blue-950/30 text-white'
                        : 'border-white/10 bg-[#050608] text-slate-300'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <CreditCard className="h-4 w-4 text-blue-400" />
                      <span>Stripe (Card / Apple Pay)</span>
                    </span>
                    <span className="text-xs text-slate-400">
                      {config?.providers.stripe ? 'Configured' : 'Requires Key'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProvider('flutterwave')}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left text-sm ${
                      provider === 'flutterwave'
                        ? 'border-blue-500 bg-blue-950/30 text-white'
                        : 'border-white/10 bg-[#050608] text-slate-300'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <CreditCard className="h-4 w-4 text-blue-400" />
                      <span>Flutterwave (Cards &amp; Bank)</span>
                    </span>
                    <span className="text-xs text-slate-400">
                      {config?.providers.flutterwave ? 'Configured' : 'Requires Key'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProvider('mobile_money')}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left text-sm ${
                      provider === 'mobile_money'
                        ? 'border-blue-500 bg-blue-950/30 text-white'
                        : 'border-white/10 bg-[#050608] text-slate-300'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Smartphone className="h-4 w-4 text-blue-400" />
                      <span>Mobile Money (MTN MoMo)</span>
                    </span>
                    <span className="text-xs text-slate-400">
                      {config?.providers.mobile_money ? 'Configured' : 'Requires Key'}
                    </span>
                  </button>
                </div>
              </div>

              {provider === 'mobile_money' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Mobile Money Phone Number (with country code)
                  </label>
                  <input
                    type="tel"
                    required
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="256770000000"
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3.5 py-2.5 font-mono text-sm text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex justify-end gap-3 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedPlan(null)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCheckout}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  {submittingCheckout && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Proceed to Pay</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
