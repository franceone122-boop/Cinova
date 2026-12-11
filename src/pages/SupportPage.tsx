import React, { useState } from 'react';
import { CheckCircle2, Mail, MessageSquare, Shield } from 'lucide-react';
import { Footer } from '../components/Footer';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';

export function SupportPage() {
  const { config, authUser } = useAuth();
  const [name, setName] = useState(authUser?.name || '');
  const [email, setEmail] = useState(authUser?.email || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/support/contact', {
        method: 'POST',
        requireAuth: false,
        body: JSON.stringify({ name, email, subject, message }),
      });
      setSent(true);
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kohereza ubutumwa ntibyakunze.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-5">
            <div>
              <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-white">
                UBUFASHA (SUPPORT CENTER)
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-400">
                Ufite ikibazo kuri depo ya MoMo, VIP Plan, cyangwa filime utabona? Twandikire hano cyangwa kuri WhatsApp.
              </p>
            </div>

            <div className="space-y-4 border-t border-white/[0.08] pt-6">
              <div className="flex items-start gap-3">
                <Mail className="mt-0.5 h-5 w-5 text-[#FF5C00]" />
                <div>
                  <p className="text-sm font-bold text-white">Imeyili y&apos;Ubufasha</p>
                  <p className="text-sm text-slate-400">
                    {config?.supportEmail || 'support@rwacinema.com'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Shield className="mt-0.5 h-5 w-5 text-[#FF5C00]" />
                <div>
                  <p className="text-sm font-bold text-white">Umutekano wa Konti</p>
                  <p className="text-sm text-slate-400">
                    Shyiramo Receiver Code yawe niba ufite ikibazo kuri Wallet.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MessageSquare className="mt-0.5 h-5 w-5 text-[#FF5C00]" />
                <div>
                  <p className="text-sm font-bold text-white">Gusuzuma Depo</p>
                  <p className="text-sm text-slate-400">
                    Andika numero ya telefone wakoresheje wishyura kugira ngo tugufashe vuba.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-7 sm:p-8">
              {sent ? (
                <div className="py-10 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
                  <h2 className="mt-4 font-display text-xl font-bold text-white">
                    Ubutumwa Bwoherejwe
                  </h2>
                  <p className="mt-2 text-sm text-slate-400">
                    Ubutumwa bwawe bwageze ku buyobozi. Turagusubiza kuri {email} vuba.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSent(false)}
                    className="mt-6 rounded-xl border border-white/15 px-4 py-2 text-xs font-bold uppercase text-white hover:bg-white/5"
                  >
                    Ohereza Ubwo Bundi
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <h2 className="font-display text-lg font-extrabold uppercase text-white">
                    Ohereza Ubutumwa
                  </h2>

                  {error && (
                    <div className="rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200">
                      {error}
                    </div>
                  )}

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
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white focus:border-[#FF5C00] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300">Ikibazo / Umutwe</label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Urugero: Depo ya MoMo, VIP Plan, cyangwa Filime"
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300">Ubutumwa Bwawe</label>
                    <textarea
                      required
                      rows={5}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Sobanura neza ikibazo ufite..."
                      className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#FF5C00] px-6 py-2.5 text-xs font-extrabold uppercase text-black hover:bg-[#FF7020] disabled:opacity-60"
                  >
                    {submitting ? 'Birimo koherezwa...' : 'Ohereza Ubutumwa'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
