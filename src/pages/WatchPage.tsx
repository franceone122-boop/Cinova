import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Film,
  Globe,
  Heart,
  Lock,
  Mic,
  Play,
  Share2,
  Star,
  Tag,
  Tv,
} from 'lucide-react';
import { Footer } from '../components/Footer';
import { resolveItemPoster } from '../components/MovieCard';
import { Navbar } from '../components/Navbar';
import { VideoPlayer } from '../components/VideoPlayer';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import { formatDate, getShareUrl } from '../lib/format';
import { EpisodeDoc, VideoDoc } from '../types/vidora';

interface CinemaItemEpisode extends EpisodeDoc {
  locked?: boolean;
  streamUrl?: string;
}

interface CinemaItemResponse {
  item: VideoDoc;
  episodes: CinemaItemEpisode[];
  locked: boolean;
  streamUrl: string;
  inWatchlist: boolean;
}

export function WatchPage() {
  const { videoId } = useParams<{ videoId: string }>();
  const { authUser } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<CinemaItemResponse | null>(null);
  const [selectedEp, setSelectedEp] = useState<CinemaItemEpisode | null>(null);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [viewsCount, setViewsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!videoId) return;
    let active = true;
    setLoading(true);
    setError('');
    apiFetch<CinemaItemResponse>(`/api/cinema/items/${encodeURIComponent(videoId)}`, {
      requireAuth: false,
    })
      .then((res) => {
        if (!active) return;
        setData(res);
        setInWatchlist(res.inWatchlist);
        setViewsCount(Number(res.item.views_count || 0));
        if (res.episodes && res.episodes.length > 0) {
          setSelectedEp(res.episodes[0]);
        } else {
          setSelectedEp(null);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Filime ntibashije gufunguka.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [videoId, authUser]);

  function handleFirstPlay() {
    if (!videoId) return;
    apiFetch<{ views_count?: number }>(`/api/videos/${encodeURIComponent(videoId)}/view`, {
      method: 'POST',
      requireAuth: false,
    })
      .then((res) => {
        if (typeof res.views_count === 'number') setViewsCount(res.views_count);
      })
      .catch(() => {});
  }

  async function handleToggleWatchlist() {
    if (!authUser) {
      navigate('/login');
      return;
    }
    if (!videoId) return;
    try {
      const res = await apiFetch<{ inWatchlist: boolean }>('/api/watchlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ videoId }),
      });
      setInWatchlist(res.inWatchlist);
    } catch {
      // ignore
    }
  }

  function handleCopyShare() {
    if (!videoId) return;
    void navigator.clipboard.writeText(getShareUrl(videoId));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  const item = data?.item;
  const activeStreamUrl = selectedEp ? selectedEp.streamUrl || '' : data?.streamUrl || '';
  const isLocked = selectedEp ? Boolean(selectedEp.locked) : Boolean(data?.locked);
  const poster = item ? resolveItemPoster(item) : undefined;
  const isEmbedIframe =
    activeStreamUrl &&
    (activeStreamUrl.includes('mega.nz/embed') ||
      activeStreamUrl.includes('youtube.com/embed') ||
      activeStreamUrl.includes('player.vimeo.com'));

  return (
    <div className="min-h-screen bg-black text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-4">
          <Link
            to="/movies"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Subira kuri Filime</span>
          </Link>
        </div>

        {loading ? (
          <div className="space-y-4">
            <div className="aspect-video w-full animate-pulse rounded-xl border border-white/10 bg-[#0B0D12]" />
            <div className="h-8 w-2/3 animate-pulse rounded bg-[#0B0D12]" />
          </div>
        ) : error ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-white/[0.08] bg-[#08090D] p-10 text-center">
            <Lock className="mx-auto h-10 w-10 text-[#FF5C00]" />
            <h1 className="mt-4 font-display text-xl font-bold text-white">Ntiboneka</h1>
            <p className="mt-2 text-sm text-slate-400">{error}</p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                to="/movies"
                className="rounded-lg bg-[#FF5C00] px-5 py-2.5 text-xs font-extrabold uppercase text-black"
              >
                Reba Ibindi
              </Link>
            </div>
          </div>
        ) : item ? (
          <div className="space-y-6">
            {/* Player or VIP Lock Screen */}
            {isLocked || !activeStreamUrl ? (
              <div className="relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-[#FF5C00]/30 bg-[#08090D] p-8 text-center">
                {poster && (
                  <img
                    src={poster}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover opacity-20 blur-sm"
                  />
                )}
                <div className="relative z-10 max-w-md space-y-4">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF5C00]/20 text-[#FF5C00] border border-[#FF5C00]/40">
                    <Crown className="h-7 w-7" />
                  </div>
                  <h2 className="font-display text-2xl font-extrabold text-white">
                    {isLocked ? 'Iyi Filime ni iya VIP' : 'Nta Video Iri kuri Iki Gice'}
                  </h2>
                  <p className="text-sm text-slate-300">
                    {isLocked
                      ? 'Gura VIP Plan ubashe kureba filime na series zose zisobanuwe mu mashusho ya HD nta nkomyi.'
                      : 'Ubuyobozi ntiburashyiraho video ya nyayo kuri iyi filime cyangwa episode.'}
                  </p>
                  {isLocked && (
                    <div className="flex flex-wrap justify-center gap-3 pt-2">
                      <Link
                        to="/vip"
                        className="inline-flex items-center gap-2 rounded-xl bg-[#FF5C00] px-5 py-3 text-xs font-extrabold uppercase text-black hover:bg-[#FF7020]"
                      >
                        <Star className="h-4 w-4 fill-current" />
                        <span>Gura VIP Plan</span>
                      </Link>
                      {!authUser && (
                        <Link
                          to="/login"
                          className="rounded-xl border border-white/20 bg-black/70 px-5 py-3 text-xs font-bold uppercase text-white"
                        >
                          Injira
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : isEmbedIframe ? (
              <div className="aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
                <iframe
                  src={activeStreamUrl}
                  title={selectedEp ? `${item.title} - ${selectedEp.title}` : item.title}
                  className="h-full w-full"
                  allowFullScreen
                />
              </div>
            ) : (
              <VideoPlayer
                src={activeStreamUrl}
                poster={poster}
                title={selectedEp ? `${item.title} - ${selectedEp.title}` : item.title}
                onFirstPlay={handleFirstPlay}
              />
            )}

            {/* Title & Actions */}
            <div className="flex flex-col justify-between gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-start">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded bg-[#FF5C00]/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#FF5C00] border border-[#FF5C00]/30">
                    {item.content_type === 'series' ? <Tv className="h-3 w-3" /> : <Film className="h-3 w-3" />}
                    {item.content_type === 'series' ? 'SERIES' : 'FILIME'}
                  </span>
                  {item.is_vip && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#FF5C00] px-2 py-0.5 text-[10px] font-extrabold uppercase text-black">
                      <Crown className="h-3 w-3" /> VIP
                    </span>
                  )}
                </div>

                <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                  {item.title}
                  {selectedEp ? ` — ${selectedEp.title}` : ''}
                </h1>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                  {item.translator && (
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                      <Mic className="h-3.5 w-3.5 text-[#FF5C00]" />
                      {item.translator}
                    </span>
                  )}
                  {item.category && (
                    <span className="inline-flex items-center gap-1">
                      <Tag className="h-3.5 w-3.5 text-[#FF5C00]" />
                      {item.category}
                    </span>
                  )}
                  {item.country && (
                    <span className="inline-flex items-center gap-1">
                      <Globe className="h-3.5 w-3.5 text-[#FF5C00]" />
                      {item.country}
                    </span>
                  )}
                  <span>·</span>
                  <span>{formatDate(item.created_at)}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{viewsCount.toLocaleString()} views</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleWatchlist}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold uppercase transition-colors ${
                    inWatchlist
                      ? 'border-[#FF5C00] bg-[#FF5C00]/15 text-[#FF5C00]'
                      : 'border-white/15 bg-[#0A0B0F] text-white hover:border-white/30'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${inWatchlist ? 'fill-current' : ''}`} />
                  <span>{inWatchlist ? 'Ku Rutonde' : 'Bika ku Rutonde'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-[#0A0B0F] px-4 py-2 text-xs font-bold uppercase text-white hover:border-white/30"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      <span className="text-emerald-400">Byakoporowe</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4 text-[#FF5C00]" />
                      <span>Sangiza</span>
                      <Copy className="h-3.5 w-3.5 text-slate-400" />
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Series Episodes Picker */}
            {data?.episodes && data.episodes.length > 0 && (
              <section className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-5">
                <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-white">
                  EPISODES ({data.episodes.length})
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                  {data.episodes.map((ep) => {
                    const active = selectedEp?.$id === ep.$id;
                    return (
                      <button
                        key={ep.$id}
                        type="button"
                        onClick={() => setSelectedEp(ep)}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-[#FF5C00] bg-[#FF5C00]/15 text-white'
                            : 'border-white/[0.08] bg-black/50 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5C00]">
                            S{ep.season_number} · EP {ep.episode_number}
                          </p>
                          <p className="mt-0.5 truncate text-xs font-bold text-white">{ep.title}</p>
                        </div>
                        {ep.locked ? (
                          <Lock className="h-4 w-4 shrink-0 text-amber-400" />
                        ) : (
                          <Play className="h-4 w-4 shrink-0 text-[#FF5C00]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Description */}
            {item.description && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  IBISOBANURO BYA FILIME
                </h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                  {item.description}
                </p>
              </div>
            )}
          </div>
        ) : null}
      </main>

      <Footer />
    </div>
  );
}
