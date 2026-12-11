import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Film, Play, Plus, Sparkles, Star } from 'lucide-react';
import heroBackdrop from '../assets/images/rwacinema_hero_backdrop_1796992586972.jpg';
import { Footer } from '../components/Footer';
import { MovieCard } from '../components/MovieCard';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { CatalogItemDoc, PublicSiteSettings, VideoDoc } from '../types/vidora';

interface CinemaHomeResponse {
  items: VideoDoc[];
  sections: CatalogItemDoc[];
  taxonomies: CatalogItemDoc[];
  settings: PublicSiteSettings;
}

export function LandingPage() {
  const { profile } = useAuth();
  const [data, setData] = useState<CinemaHomeResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/cinema/home')
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (active && res) setData(res as CinemaHomeResponse);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const items = data?.items || [];
  const sections = data?.sections || [];
  const categories = (data?.taxonomies || []).filter((t) => t.type === 'category');

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-white/[0.06] bg-black">
        <div className="absolute inset-0">
          <img
            src={heroBackdrop}
            alt="RwaCinema Cinema Backdrop"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black via-black/85 to-black/40" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/60" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="max-w-xl">
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              RwaCinema
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-300 sm:text-lg">
              Reba filime na series zisobanuye mu Kinyarwanda n&apos;amashusho meza aho uri hose.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/search"
                className="inline-flex min-h-[46px] items-center gap-2.5 rounded-lg bg-[#FF5C00] px-6 py-3 text-sm font-extrabold text-black shadow-lg shadow-[#FF5C00]/20 transition-colors hover:bg-[#FF7020]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Shakisha Filime</span>
              </Link>

              <Link
                to="/vip"
                className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-white/15 bg-black/50 px-5 py-3 text-sm font-bold text-white backdrop-blur-sm transition-colors hover:border-[#FF5C00]/50 hover:text-[#FF5C00]"
              >
                <Star className="h-4 w-4 text-[#FF5C00]" />
                <span>Reba VIP Plans</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Catalog / Home Sections */}
      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] animate-pulse rounded-xl border border-white/[0.06] bg-[#0B0D12]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-10 text-center sm:p-14">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FF5C00]/30 bg-[#FF5C00]/10 text-[#FF5C00]">
              <Film className="h-7 w-7" />
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold text-white">
              Nta filime zirashyirwaho ubu
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
              Urubuga rwiteguye kwakira filime na series zisobanuwe mu Kinyarwanda. Tangira unyuze mu ishakiro cyangwa winjire nka Admin wongereho filime.
            </p>

            {categories.length > 0 && (
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {categories.slice(0, 6).map((cat) => (
                  <Link
                    key={cat.item_id}
                    to={`/search?category=${encodeURIComponent(cat.name)}`}
                    className="rounded-lg border border-white/10 bg-black px-3.5 py-1.5 text-xs font-semibold text-slate-300 hover:border-[#FF5C00]/40 hover:text-[#FF5C00]"
                  >
                    {cat.name}
                  </Link>
                ))}
              </div>
            )}

            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                to="/movies"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-white/5"
              >
                <Sparkles className="h-4 w-4 text-[#FF5C00]" />
                <span>Reba Filime Zose</span>
              </Link>
              {profile?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF5C00] px-5 py-2.5 text-xs font-extrabold uppercase tracking-wider text-black hover:bg-[#FF7020]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Ongeramo Filime (Admin)</span>
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-12">
            {sections.map((sec) => {
              const secItems = items.filter(
                (it) =>
                  (it.home_section || '').toLowerCase() === sec.name.toLowerCase() ||
                  (it.home_section || '').toLowerCase() === sec.slug.toLowerCase()
              );
              if (secItems.length === 0) return null;
              return (
                <section key={sec.item_id || sec.name}>
                  <div className="mb-5 flex items-center justify-between">
                    <h2 className="font-display text-xl font-bold tracking-tight text-white">
                      {sec.name}
                    </h2>
                    <Link
                      to={`/movies?section=${encodeURIComponent(sec.name)}`}
                      className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF5C00] hover:underline"
                    >
                      <span>Zose</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {secItems.map((item) => (
                      <MovieCard key={item.$id} item={item} />
                    ))}
                  </div>
                </section>
              );
            })}

            {/* Always render Latest Releases row for all ready public items */}
            <section>
              <div className="mb-5 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold tracking-tight text-white">
                  Filime &amp; Series Zose
                </h2>
                <Link
                  to="/movies"
                  className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#FF5C00] hover:underline"
                >
                  <span>Reba Zose</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {items.map((item) => (
                  <MovieCard key={item.$id} item={item} />
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      <Footer initialSettings={data?.settings} />
    </div>
  );
}
