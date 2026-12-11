import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Filter,
  History,
  ImagePlus,
  Loader2,
  Phone,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import { Footer } from '../components/Footer';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import { uploadThumbnailToAppwrite } from '../lib/chunkedUploader';
import { formatDateTime, formatRwf } from '../lib/format';
import { MomoDepositDoc, PublicSiteSettings } from '../types/vidora';

interface WalletResponse {
  balance: number;
  receiverCode: string;
  affiliateBalance: number;
  affiliateCode: string;
  deposits: MomoDepositDoc[];
  settings: PublicSiteSettings;
}

export function WalletPage() {
  const { refreshProfile } = useAuth();
  const [data, setData] = useState<WalletResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [provider, setProvider] = useState<'mtn_momo' | 'airtel_money'>('mtn_momo');
  const [amount, setAmount] = useState('5000');
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState('');

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUssd, setCopiedUssd] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadWallet = useCallback(async () => {
    try {
      const res = await apiFetch<WalletResponse>('/api/wallet');
      setData(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const merchantCodeRaw = (data?.settings.momo_merchant_code || '').trim();
  const hasCode = merchantCodeRaw && merchantCodeRaw.toUpperCase() !== 'N/A';
  const codeValue = hasCode ? merchantCodeRaw : 'code';
  const amtClean = Math.max(0, Math.round(Number(amount || 0))) || 'amafaranga';

  const mtnUssd = `*182*8*1*${codeValue}*${amtClean}#`;
  const airtelUssd = `*182*8*1*88${codeValue}*${amtClean}#`;
  const activeUssd = provider === 'mtn_momo' ? mtnUssd : airtelUssd;

  function copyReceiverCode() {
    if (!data?.receiverCode) return;
    void navigator.clipboard.writeText(data.receiverCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  }

  function copyUssdCode() {
    void navigator.clipboard.writeText(activeUssd);
    setCopiedUssd(true);
    window.setTimeout(() => setCopiedUssd(false), 1800);
  }

  function handleScreenshotChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setScreenshotFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setScreenshotPreview(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitDeposit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const numAmount = Math.round(Number(amount));
    if (!Number.isFinite(numAmount) || numAmount < 100) {
      setNotice({ type: 'err', text: 'Andika umubare w’amafaranga wemewe (guhera kuri 100 RWF).' });
      return;
    }
    if (!senderName.trim() || !senderPhone.trim()) {
      setNotice({ type: 'err', text: 'Uzuza amazina yawe na numero ya telefone.' });
      return;
    }

    setSubmitting(true);
    try {
      let screenshotFileId = '';
      if (screenshotFile) {
        screenshotFileId = await uploadThumbnailToAppwrite(screenshotFile);
      }

      await apiFetch('/api/wallet/deposit', {
        method: 'POST',
        body: JSON.stringify({
          provider,
          amount: numAmount,
          senderName: senderName.trim(),
          senderPhone: senderPhone.trim(),
          screenshotFileId,
        }),
      });

      setSenderName('');
      setSenderPhone('');
      setScreenshotFile(null);
      setScreenshotPreview('');
      setNotice({
        type: 'ok',
        text: 'Ubusabe bwawe bwoherejwe! Admin agiye kubisuzuma yemeze amafaranga kuri Wallet yawe.',
      });
      await Promise.all([loadWallet(), refreshProfile()]);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Kohereza ubusabe ntibyakunze.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  const filteredDeposits = (data?.deposits || []).filter(
    (d) => statusFilter === 'all' || d.status === statusFilter
  );

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-4 flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Inyuma</span>
          </Link>
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl">
              IKOFI YANJYE
            </h1>
            <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
              CUNGA AMADEPO N&apos;AMATEKA.
            </p>
          </div>

          <Link
            to="/profile"
            aria-label="Igenamiterere rya konti"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#0A0B0F] text-slate-400 hover:border-white/25 hover:text-white"
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>

        {/* Top 2 Summary Cards */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex items-center justify-between rounded-2xl border border-[#FF5C00]/30 bg-gradient-to-br from-[#140B06] to-[#08090D] p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#FF5C00]/30 bg-[#FF5C00]/15 text-[#FF5C00]">
                <Wallet className="h-6 w-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">BALANCE</p>
                <p className="mt-1 font-display text-3xl font-extrabold tabular-nums text-white">
                  {loading ? '...' : formatRwf(data?.balance || 0).replace(' RWF', '')}{' '}
                  <span className="text-sm font-bold text-[#FF5C00]">RWF</span>
                </p>
              </div>
            </div>

            <Link
              to="/vip"
              aria-label="Gura VIP Plan"
              className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#22C55E] text-black shadow-lg shadow-[#22C55E]/20 transition-transform hover:scale-105"
            >
              <ArrowUpRight className="h-5 w-5" />
            </Link>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  RECEIVER CODE
                </p>
                <p className="mt-1 font-mono text-2xl font-extrabold tracking-[0.22em] text-white">
                  {loading ? '------' : data?.receiverCode || '627788'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={copyReceiverCode}
              aria-label="Koporora Receiver Code"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-slate-400 hover:border-white/25 hover:text-white"
            >
              {copiedCode ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Main 2-Column Deposit + History */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Deposit Form */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6 lg:col-span-5">
            <h2 className="flex items-center gap-2 font-display text-base font-extrabold uppercase tracking-wide text-white">
              <Plus className="h-4 w-4 text-[#FF5C00]" />
              <span>ONGERAMO AMAFARANGA</span>
            </h2>

            {/* Recipient Box */}
            <div className="mt-4 flex items-center justify-between rounded-xl border border-[#FF5C00]/25 bg-[#120C07] px-4 py-3.5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  UWACYIRA (RECIPIENT)
                </p>
                <p className="mt-0.5 text-sm font-extrabold uppercase text-white">
                  {data?.settings.momo_business_name || 'RWACINEMA'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  MOMO CODE
                </p>
                <p className="mt-0.5 font-mono text-sm font-extrabold text-[#FF5C00]">
                  {data?.settings.momo_merchant_code || 'N/A'}
                </p>
              </div>
            </div>

            {notice && (
              <div
                className={`mt-4 rounded-xl border p-3.5 text-xs ${
                  notice.type === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                    : 'border-red-500/30 bg-red-950/30 text-red-200'
                }`}
              >
                {notice.text}
              </div>
            )}

            <form onSubmit={handleSubmitDeposit} className="mt-5 space-y-4">
              {/* Step 1: Provider */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  1. HITAMO UMUYOBORO UKORESHA (MTN CYANGWA AIRTEL)
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setProvider('mtn_momo')}
                    className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-extrabold uppercase transition-colors ${
                      provider === 'mtn_momo'
                        ? 'border-[#FACC15] bg-[#FACC15] text-black'
                        : 'border-white/10 bg-black text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>MTN MOMO</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvider('airtel_money')}
                    className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-extrabold uppercase transition-colors ${
                      provider === 'airtel_money'
                        ? 'border-[#EF4444] bg-[#EF4444] text-white'
                        : 'border-white/10 bg-black text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span>AIRTEL MONEY</span>
                  </button>
                </div>
              </div>

              {/* Step 2: Amount */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  2. UMUBARE W&apos;AMAFARANGA (RWF)
                </label>
                <input
                  type="number"
                  min={100}
                  step={100}
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-4 py-3 font-mono text-sm font-bold text-white focus:border-[#FF5C00] focus:outline-none"
                />
              </div>

              {/* USSD Dial Box */}
              <div
                className={`rounded-xl border p-4 ${
                  provider === 'mtn_momo'
                    ? 'border-[#FACC15]/30 bg-[#181406]'
                    : 'border-[#EF4444]/30 bg-[#1A0808]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-white">
                    {provider === 'mtn_momo' ? 'KURI MTN KANDA IYI CODE:' : 'KURI AIRTEL KANDA IYI CODE:'}
                  </span>
                  <button
                    type="button"
                    onClick={copyUssdCode}
                    className="inline-flex items-center gap-1 text-[11px] font-bold uppercase text-slate-300 hover:text-white"
                  >
                    {copiedUssd ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400">BYAKOPOROWE</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>COPY</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="mt-2.5 rounded-lg border border-white/10 bg-black/70 px-3 py-2.5 text-center font-mono text-sm font-bold text-[#FACC15]">
                  {activeUssd}
                </div>

                <a
                  href={`tel:${encodeURIComponent(activeUssd)}`}
                  className={`mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl text-xs font-extrabold uppercase transition-opacity hover:opacity-90 ${
                    provider === 'mtn_momo'
                      ? 'bg-[#FACC15] text-black'
                      : 'bg-[#EF4444] text-white'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>
                    {provider === 'mtn_momo' ? 'KANDA HANO WISHYURE (MTN)' : 'KANDA HANO WISHYURE (AIRTEL)'}
                  </span>
                </a>

                <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5 text-[11px] text-slate-300">
                  <p>
                    <span className="font-bold text-[#FACC15]">MTN:</span>{' '}
                    <span className="font-mono">*182*8*1*{codeValue}*amafaranga#</span>
                  </p>
                  <p>
                    <span className="font-bold text-[#EF4444]">Airtel:</span>{' '}
                    <span className="font-mono">*182*8*1*88{codeValue}*amafaranga#</span>
                  </p>
                </div>
              </div>

              {/* Name & Phone */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    AMAZINA YAWE
                  </label>
                  <input
                    type="text"
                    required
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Amazina yose"
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs font-semibold text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    TELEFONE (078... / 073...)
                  </label>
                  <input
                    type="tel"
                    required
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                    placeholder="078..."
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs font-semibold text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
                  />
                </div>
              </div>

              {/* Screenshot Upload */}
              <div>
                <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <ImagePlus className="h-3.5 w-3.5 text-[#FF5C00]" />
                  <span>SCREENSHOT Y&apos;UBWISHYU</span>
                </label>

                <label className="mt-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#FF5C00]/35 bg-[#120B06] px-4 py-6 text-center transition-colors hover:border-[#FF5C00]/70">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleScreenshotChange}
                    className="hidden"
                  />
                  {screenshotPreview ? (
                    <div className="space-y-2">
                      <img
                        src={screenshotPreview}
                        alt="Screenshot preview"
                        className="mx-auto max-h-32 rounded-lg border border-white/10 object-contain"
                      />
                      <p className="text-[11px] font-semibold text-emerald-400">
                        {screenshotFile?.name} (Kanda hano uhindure)
                      </p>
                    </div>
                  ) : (
                    <>
                      <ImagePlus className="h-5 w-5 text-[#FF5C00]" />
                      <span className="mt-2 text-xs font-bold text-slate-200">
                        Kanda hano ushyiremo Screenshot ya MoMo
                      </span>
                    </>
                  )}
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF5C00] px-4 py-3 text-xs font-extrabold uppercase tracking-wider text-black transition-colors hover:bg-[#FF7020] disabled:opacity-60"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span>{submitting ? 'BIRI KOHEREZWA...' : 'OHEREZA UBUSABE'}</span>
              </button>
            </form>
          </section>

          {/* Right: AMATEKA (Deposit History) */}
          <section className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
              <h2 className="flex items-center gap-2 font-display text-base font-extrabold uppercase tracking-wide text-white">
                <History className="h-4 w-4 text-[#FF5C00]" />
                <span>AMATEKA</span>
              </h2>

              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-slate-500" />
                {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-[10px] font-bold uppercase ${
                      statusFilter === st
                        ? 'bg-[#FF5C00] text-black'
                        : 'border border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {st === 'all'
                      ? 'Byose'
                      : st === 'pending'
                        ? 'Bitegereje'
                        : st === 'approved'
                          ? 'Byemejwe'
                          : 'Byanzwe'}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="py-16 text-center text-xs text-slate-500">Birimo gufungura amateka...</div>
            ) : filteredDeposits.length === 0 ? (
              <div className="flex min-h-[260px] flex-col items-center justify-center text-center">
                <Clock className="h-8 w-8 text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-slate-300">Nta madepo urakorwa.</p>
                <p className="mt-1 text-xs text-slate-500">
                  Amadepo yose wohereje azajya agaragara hano hamwe n&apos;icyo agezeho.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {filteredDeposits.map((dep) => (
                  <div
                    key={dep.$id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/50 p-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-extrabold tabular-nums text-white">
                          {formatRwf(dep.amount_rwf)}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            dep.provider === 'mtn_momo'
                              ? 'bg-[#FACC15]/15 text-[#FACC15]'
                              : 'bg-[#EF4444]/15 text-[#EF4444]'
                          }`}
                        >
                          {dep.provider === 'mtn_momo' ? 'MTN MoMo' : 'Airtel Money'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {dep.sender_name} · {dep.sender_phone} · {formatDateTime(dep.created_at)}
                      </p>
                      {dep.admin_note && (
                        <p className="mt-1 text-xs text-amber-300">Impamvu: {dep.admin_note}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {dep.status === 'approved' ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Byemejwe
                        </span>
                      ) : dep.status === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/15 px-2.5 py-1 text-[10px] font-bold uppercase text-red-300">
                          Byanzwe
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold uppercase text-amber-300">
                          <Clock className="h-3 w-3" />
                          Birimo gusuzumwa
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      <Footer initialSettings={data?.settings} />
    </div>
  );
}
