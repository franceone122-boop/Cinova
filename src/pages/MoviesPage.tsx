import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Film, Search } from 'lucide-react';
import { Footer } from '../components/Footer';
import { MovieCard } from '../components/MovieCard';
import { Navbar } from '../components/Navbar';
import { CatalogItemDoc, VideoDoc } from '../types/vidora';

export function MoviesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [typeFilter, setTypeFilter] = useState(searchParams.get('type') || 'all');
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get('category') || 'all');
  const [items, setItems] = useState<VideoDoc[]>([]);
  const [taxonomies, setTaxonomies] = useState<CatalogItemDoc[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams();
    if (typeFilter !== 'all') params.set('type', typeFilter);
    if (categoryFilter !== 'all') params.set('category', categoryFilter);
    const section = searchParams.get('section');
    if (section) params.set('section', section);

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
  }, [typeFilter, categoryFilter, searchParams]);

  const categories = taxonomies.filter((t) => t.type === 'category');

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div>
            <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-white">
              FILIME NA SERIES
            </h1>
            <p className="mt-1 text-xs font-medium uppercase tracking-wider text-slate-400">
              Hitamo filime cyangwa series zisobanuye mu Kinyarwanda.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: 'BYOSE' },
              { id: 'movie', label: 'FILIME' },
              { id: 'series', label: 'SERIES' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setTypeFilter(tab.id);
                  if (tab.id === 'all') {
                    searchParams.delete('type');
                  } else {
                    searchParams.set('type', tab.id);
                  }
                  setSearchParams(searchParams);
                }}
                className={`rounded-lg px-4 py-2 text-xs font-bold tracking-wider transition-colors ${
                  typeFilter === tab.id
                    ? 'bg-[#FF5C00] text-black'
                    : 'border border-white/10 bg-[#0A0B0F] text-slate-300 hover:border-white/25'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Category Filter Strip */}
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              categoryFilter === 'all'
                ? 'border border-[#FF5C00]/40 bg-[#FF5C00]/15 text-[#FF5C00]'
                : 'border border-white/10 bg-[#0A0B0F] text-slate-400 hover:text-white'
            }`}
          >
            Byose
          </button>
          {categories.map((cat) => (
            <button
              key={cat.item_id || cat.name}
              type="button"
              onClick={() => setCategoryFilter(cat.name)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                categoryFilter.toLowerCase() === cat.name.toLowerCase()
                  ? 'border border-[#FF5C00]/40 bg-[#FF5C00]/15 text-[#FF5C00]'
                  : 'border border-white/10 bg-[#0A0B0F] text-slate-400 hover:text-white'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Grid */}
        <div className="mt-8">
          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[3/4] animate-pulse rounded-xl border border-white/[0.06] bg-[#0B0D12]"
                />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-12 text-center">
              <Film className="mx-auto h-10 w-10 text-slate-500" />
              <p className="mt-3 text-sm font-semibold text-white">Nta filime zibonetse muri iki cyiciro.</p>
              <Link
                to="/search"
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#FF5C00] px-4 py-2 text-xs font-bold text-black"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Shakisha Ibindi</span>
              </Link>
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
