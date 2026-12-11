import { Footer } from '../components/Footer';
import { Navbar } from '../components/Navbar';

export function TermsPage() {
  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
        <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-white">
          AMATEGEKO N&apos;AMABWIRIZA (TERMS &amp; CONDITIONS)
        </h1>
        <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          RWACINEMA STREAMING SERVICE
        </p>

        <div className="mt-8 space-y-6 rounded-2xl border border-white/[0.08] bg-[#08090D] p-7 text-sm leading-relaxed text-slate-300">
          <section>
            <h2 className="font-display text-base font-bold text-white">1. Ikoreshwa ry&apos;Urubuga</h2>
            <p className="mt-2">
              RwaCinema itanga serivisi yo kureba filime na series zisobanuwe mu Kinyarwanda binyuze kuri interineti. Konti yawe ni iyawe bwite kandi ntugomba kuyisangira n&apos;abantu benshi icyarimwe.
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-bold text-white">2. Kwishyura &amp; VIP Plans</h2>
            <p className="mt-2">
              Amafaranga ashyizwe kuri Wallet akoreshwa mu kugura VIP Plan zose ziri ku rubuga. Iyo umaze gukora depo ya MTN MoMo cyangwa Airtel Money no kohereza Screenshot, ubuyobozi busuzuma ubusabe mu minota mike bukemeza amafaranga kuri Wallet yawe.
            </p>
          </section>
          <section>
            <h2 className="font-display text-base font-bold text-white">3. Uburenganzira &amp; Ubufasha</h2>
            <p className="mt-2">
              Ufite ikibazo kuri depo cyangwa video itagaragara neza, twandikire unyuze kuri Support Center cyangwa kuri WhatsApp iri hasi ku rubuga.
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
