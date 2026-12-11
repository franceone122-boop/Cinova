import { Link } from 'react-router-dom';
import { Crown, Film, Play, Tv } from 'lucide-react';
import { VideoDoc } from '../types/vidora';
import actionPoster from '../assets/images/poster_action_thriller_1796992588066.jpg';
import dramaPoster from '../assets/images/poster_drama_hills_1796992589662.jpg';
import scifiPoster from '../assets/images/poster_scifi_horizon_1796992588905.jpg';
import mysteryPoster from '../assets/images/poster_mystery_midnight_1796992587147.jpg';

const FALLBACK_POSTERS = [actionPoster, dramaPoster, scifiPoster, mysteryPoster];

export function resolveItemPoster(item: VideoDoc): string {
  if (item.thumbnail_id) {
    return `/api/thumbnails/${item.thumbnail_id}`;
  }
  if (item.poster_url) {
    return item.poster_url;
  }
  const hash = Array.from(item.title || item.$id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return FALLBACK_POSTERS[hash % FALLBACK_POSTERS.length];
}

export function MovieCard({ item }: { item: VideoDoc }) {
  const poster = resolveItemPoster(item);
  const isSeries = item.content_type === 'series';

  return (
    <Link
      to={`/watch/${item.$id}`}
      className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0D12] transition-all duration-200 hover:-translate-y-1 hover:border-[#FF5C00]/50"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-gradient-to-br from-[#141722] to-[#08090D]">
        <img
          src={poster}
          alt={item.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent opacity-80" />

        {/* Top Badges */}
        <div className="absolute left-2.5 right-2.5 top-2.5 flex items-center justify-between gap-1.5">
          <span className="inline-flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-200 backdrop-blur-sm">
            {isSeries ? <Tv className="h-3 w-3 text-[#FF5C00]" /> : <Film className="h-3 w-3 text-[#FF5C00]" />}
            {isSeries ? 'SERIES' : 'FILIME'}
          </span>

          {item.is_vip ? (
            <span className="inline-flex items-center gap-1 rounded bg-[#FF5C00] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-black">
              <Crown className="h-3 w-3" />
              VIP
            </span>
          ) : (
            <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 border border-emerald-500/30">
              UBUNTU
            </span>
          )}
        </div>

        {/* Center Play Hover Overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FF5C00] text-black shadow-lg shadow-[#FF5C00]/30">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </span>
        </div>

        {/* Bottom Metadata */}
        <div className="absolute inset-x-0 bottom-0 p-3">
          <h3 className="line-clamp-1 font-display text-sm font-bold text-white group-hover:text-[#FF5C00] transition-colors">
            {item.title}
          </h3>
          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="truncate">{item.translator || 'Irasobanuwe'}</span>
            {item.release_year ? <span className="shrink-0 font-mono">{item.release_year}</span> : null}
          </div>
        </div>
      </div>
    </Link>
  );
}
