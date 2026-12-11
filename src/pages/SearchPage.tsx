import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Film, Globe, KeyRound, LayoutGrid, Mic, Search, Tag } from 'lucide-react';
import { Footer } from '../components/Footer';
import { MovieCard } from '../components/MovieCard';
import { Navbar } from '../components/Navbar';
import { CatalogItemDoc, VideoDoc } from '../types/vidora';

export function SearchPage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [type, setType] = useState(searchParams.get('type') || 'all');
  const [category, setCategory] = useState(searchParams.get('category') || 'all');
  const [translator, setTranslator] = useState(searchParams.get('translator') || 'all');
  const [country, setCountry] = useState(searchParams.get('country') || 'all');

  const [items, setItems] = useState<VideoDoc[]>([]);
  const [taxonomies, setTaxonomies] = useState<CatalogItemDoc[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (type !== 'all') params.set('type', type);
    if (category !== 'all') params.set('category', category);
    if (translator !== 'all') params.set('translator', translator);
    if (country !== 'all') params.set('country', country);

    const timer = window.setTimeout(() => {
      setLoading(true);
      fetch(`/api/cinema/catalog?${params.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((res) => {
          if (res) {
            setItems(res.items || []);
            setTaxonomies(res.taxonomies || []);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 150);

    return () => window.clearTimeout(timer);
  }, [query, type, category, translator, country]);

  const categories = taxonomies.filter((t) => t.type === 'category');
  const translators = taxonomies.filter((t) => t.type === 'translator');
  const countries = taxonomies.filter((t) => t.type === 'country');

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Inyuma</span>
          </Link>
        </div>

        <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
          ISHAKIRO
        </h1>
        <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          SHAKISHA FILIME N&apos;ABASOBANUZI UKUNDA.
        </p>

        {/* Search Input */}
        <div className="relative mt-6">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Andika izina rya filime hano..."
            className="w-full rounded-xl border border-white/[0.08] bg-[#08090D] py-3.5 pl-11 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-[#FF5C00] focus:outline-none"
          />
        </div>

        {/* 4 Dropdown Filters */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Film className="h-3 w-3 text-[#FF5C00]" />
              <span>UBWOKO</span>
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-[#08090D] px-3.5 py-2.5 text-xs font-bold uppercase text-white focus:border-[#FF5C00] focus:outline-none"
            >
              <option value="all">BYOSE</option>
              <option value="movie">FILIME</option>
              <option value="series">SERIES</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Tag className="h-3 w-3 text-[#FF5C00]" />
              <span>IBYICIRO</span>
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-[#08090D] px-3.5 py-2.5 text-xs font-bold uppercase text-white focus:border-[#FF5C00] focus:outline-none"
            >
              <option value="all">BYOSE</option>
              {categories.map((c) => (
                <option key={c.item_id || c.name} value={c.name}>
                  {c.name.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <KeyRound className="h-3 w-3 text-[#FF5C00]" />
              <span>ABASOBANUZI</span>
            </label>
            <select
              value={translator}
              onChange={(e) => setTranslator(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-[#08090D] px-3.5 py-2.5 text-xs font-bold uppercase text-white focus:border-[#FF5C00] focus:outline-none"
            >
              <option value="all">BOSE</option>
              {translators.map((tr) => (
                <option key={tr.item_id || tr.name} value={tr.name}>
                  {tr.name.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Globe className="h-3 w-3 text-[#FF5C00]" />
              <span>IGIHUGU</span>
            </label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-xl border border-white/[0.08] bg-[#08090D] px-3.5 py-2.5 text-xs font-bold uppercase text-white focus:border-[#FF5C00] focus:outline-none"
            >
              <option value="all">BYOSE</option>
              {countries.map((cn) => (
                <option key={cn.item_id || cn.name} value={cn.name}>
                  {cn.name.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Results Count */}
        <div className="mt-7 flex items-center justify-between border-t border-white/[0.06] pt-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
            <LayoutGrid className="h-4 w-4 text-[#FF5C00]" />
            <span className="tabular-nums">{items.length} IBISUBIZO BIBONETSE</span>
          </div>
        </div>

        {/* Results Box */}
        <div className="mt-4">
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
            <div className="flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#06070B] p-8 text-center">
              <Mic className="h-8 w-8 text-slate-600" />
              <p className="mt-3 text-sm font-semibold text-slate-300">
                Nta filime cyangwa umusobanuzi bihuye n&apos;ibyo ushakisha.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setType('all');
                  setCategory('all');
                  setTranslator('all');
                  setCountry('all');
                }}
                className="mt-4 rounded-lg border border-white/15 px-4 py-2 text-xs font-bold uppercase text-white hover:bg-white/5"
              >
                Subira kuri Byose
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {items.map((item) => (
                <MovieCard key={item.$id} item={item} />
              ))}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
