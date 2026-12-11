import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Search, Trash2 } from 'lucide-react';
import { Footer } from '../components/Footer';
import { MovieCard } from '../components/MovieCard';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import { VideoDoc } from '../types/vidora';

export function WatchlistPage() {
  const { authUser } = useAuth();
  const [items, setItems] = useState<VideoDoc[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authUser) {
      setLoading(false);
      return;
    }
    apiFetch<{ items: VideoDoc[] }>('/api/watchlist')
      .then((res) => setItems(res.items || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [authUser]);

  async function removeItem(videoId: string) {
    try {
      await apiFetch('/api/watchlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ videoId }),
      });
      setItems((prev) => prev.filter((it) => it.$id !== videoId));
    } catch {
      // ignore
    }
  }

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="border-b border-white/[0.08] pb-6">
          <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-white">
            URUTONDE RWANJYE
          </h1>
          <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
            FILIME NA SERIES WABITSE KUGIRA NGO UZIREBE NYUMA.
          </p>
        </div>

        {!authUser ? (
          <div className="mt-8 rounded-2xl border border-white/[0.08] bg-[#08090D] p-12 text-center">
            <Heart className="mx-auto h-10 w-10 text-[#FF5C00]" />
            <h2 className="mt-4 font-display text-xl font-bold text-white">
              Injira muri konti yawe
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Ukeneye kwinjira kugira ngo ubike kandi urebe urutonde rwawe rwa filime ukunda.
            </p>
            <Link
              to="/login"
              className="mt-6 inline-flex rounded-lg bg-[#FF5C00] px-6 py-2.5 text-xs font-extrabold uppercase text-black"
            >
              Injira Hano
            </Link>
          </div>
        ) : loading ? (
          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] animate-pulse rounded-xl border border-white/[0.06] bg-[#0B0D12]"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-white/[0.08] bg-[#08090D] p-12 text-center">
            <Heart className="mx-auto h-10 w-10 text-slate-600" />
            <p className="mt-3 text-sm font-semibold text-white">Urutonde rwawe ruracyarimo ubusa.</p>
            <p className="mt-1 text-xs text-slate-500">
              Kanda kuri filime ukunda hanyuma uyishyire ku rutonde rwawe.
            </p>
            <Link
              to="/search"
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#FF5C00] px-5 py-2.5 text-xs font-extrabold uppercase text-black"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Shakisha Filime</span>
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {items.map((item) => (
              <div key={item.$id} className="relative">
                <MovieCard item={item} />
                <button
                  type="button"
                  onClick={() => removeItem(item.$id)}
                  aria-label="Kura ku rutonde"
                  className="absolute bottom-3 right-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/80 text-slate-300 hover:border-red-500 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
