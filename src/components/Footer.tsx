import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { PublicSiteSettings } from '../types/vidora';
import { RwaLogo } from './RwaLogo';

const DEFAULT_SETTINGS: PublicSiteSettings = {
  site_name: 'RwaCinema',
  support_email: 'patiencesupport@rwacinema.com',
  momo_business_name: 'RWACINEMA',
  momo_merchant_code: 'N/A',
  momo_support_phone: '+250794488831',
  footer_quote: "Reba filime kw'isi hose filime zabasobanuza mukunda ndetse ntabwo mwakunze kubuntu",
  footer_whatsapp: 'https://wa.me/250794488831',
  footer_youtube: '',
  footer_instagram: '',
  footer_tiktok: '',
};

export function Footer({ initialSettings }: { initialSettings?: PublicSiteSettings }) {
  const [settings, setSettings] = useState<PublicSiteSettings>(initialSettings || DEFAULT_SETTINGS);

  useEffect(() => {
    if (initialSettings) {
      setSettings(initialSettings);
      return;
    }
    fetch('/api/cinema/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.settings) setSettings(data.settings);
      })
      .catch(() => {});
  }, [initialSettings]);

  return (
    <>
      <footer className="border-t border-white/[0.06] bg-black py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
            {/* Brand + Quote */}
            <div className="space-y-4">
              <RwaLogo />
              <p className="max-w-xs text-xs italic leading-relaxed text-slate-400">
                &ldquo;{settings.footer_quote}&rdquo;
              </p>
            </div>

            {/* QUICK LINKS */}
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-white">
                QUICK LINKS
              </h3>
              <ul className="mt-4 space-y-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <li>
                  <Link to="/support" className="hover:text-[#FF5C00] transition-colors">
                    SUPPORT CENTER
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-[#FF5C00] transition-colors">
                    TERMS &amp; CONDITIONS
                  </Link>
                </li>
              </ul>
            </div>

            {/* CONTACT */}
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-white">
                CONTACT
              </h3>
              <ul className="mt-4 space-y-2.5 text-xs font-medium text-slate-400">
                <li>{settings.momo_support_phone}</li>
                <li className="uppercase">{settings.support_email}</li>
              </ul>
            </div>

            {/* FOLLOW US */}
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-widest text-white">
                FOLLOW US
              </h3>
              <div className="mt-4 space-y-3">
                <a
                  href={settings.footer_whatsapp || 'https://wa.me/250794488831'}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 text-xs font-semibold text-white hover:text-[#22C55E] transition-colors"
                >
                  <MessageCircle className="h-4 w-4 text-[#22C55E]" />
                  <span>Filime</span>
                </a>
                <div className="flex items-center gap-3 text-slate-400">
                  <a
                    href={settings.footer_youtube || '#'}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="YouTube"
                    className="rounded-md border border-white/10 px-2 py-1 text-[10px] font-bold hover:border-white/25 hover:text-white"
                  >
                    YT
                  </a>
                  <a
                    href={settings.footer_instagram || '#'}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Instagram"
                    className="rounded-md border border-white/10 px-2 py-1 text-[10px] font-bold hover:border-white/25 hover:text-white"
                  >
                    IG
                  </a>
                  <a
                    href={settings.footer_tiktok || '#'}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="TikTok"
                    className="rounded-md border border-white/10 px-2 py-1 text-[10px] font-bold hover:border-white/25 hover:text-white"
                  >
                    TT
                  </a>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-10 border-t border-white/[0.06] pt-6 text-[11px] text-slate-500">
            © {new Date().getFullYear()} {settings.site_name}. Uburenganzira bwose burabitswe.
          </div>
        </div>
      </footer>

      {/* Floating Green WhatsApp FAB */}
      <a
        href={settings.footer_whatsapp || 'https://wa.me/250794488831'}
        target="_blank"
        rel="noreferrer"
        aria-label="Tuvugishe kuri WhatsApp"
        className="fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-[#22C55E] text-white shadow-lg shadow-[#22C55E]/30 transition-transform hover:scale-105"
      >
        <MessageCircle className="h-6 w-6" />
      </a>
    </>
  );
}
