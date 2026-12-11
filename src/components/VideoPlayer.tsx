import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatDuration } from '../lib/format';

export interface VideoQualityVariant {
  label: string;
  streamUrl: string;
}

interface VideoPlayerProps {
  src: string;
  poster?: string;
  title: string;
  variants?: VideoQualityVariant[];
  onFirstPlay?: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function VideoPlayer({ src, poster, title, variants = [], onFirstPlay }: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playedOnceRef = useRef(false);

  const [activeSrc, setActiveSrc] = useState(src);
  const [activeQuality, setActiveQuality] = useState('Original');
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [menuOpen, setMenuOpen] = useState<'none' | 'speed' | 'quality'>('none');
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setActiveSrc(src);
    setActiveQuality('Original');
  }, [src]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  function revealControls() {
    setControlsVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    if (playing) {
      hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 2600);
    }
  }

  function togglePlay() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play();
    } else {
      vid.pause();
    }
  }

  function handleSeek(e: React.ChangeEvent<HTMLInputElement>) {
    const vid = videoRef.current;
    if (!vid) return;
    const next = Number(e.target.value);
    vid.currentTime = next;
    setCurrentTime(next);
  }

  function handleVolumeChange(e: React.ChangeEvent<HTMLInputElement>) {
    const vid = videoRef.current;
    if (!vid) return;
    const val = Number(e.target.value);
    vid.volume = val;
    vid.muted = val === 0;
    setVolume(val);
    setMuted(val === 0);
  }

  function toggleMute() {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = !vid.muted;
    setMuted(vid.muted);
  }

  function selectSpeed(rate: number) {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = rate;
    setPlaybackRate(rate);
    setMenuOpen('none');
  }

  function selectQuality(label: string, nextUrl: string) {
    const vid = videoRef.current;
    if (!vid) return;
    const resumeAt = vid.currentTime;
    const wasPlaying = !vid.paused;
    setActiveQuality(label);
    setActiveSrc(nextUrl);
    setMenuOpen('none');

    const onLoaded = () => {
      vid.currentTime = resumeAt;
      vid.playbackRate = playbackRate;
      if (wasPlaying) void vid.play();
      vid.removeEventListener('loadedmetadata', onLoaded);
    };
    vid.addEventListener('loadedmetadata', onLoaded);
  }

  async function toggleFullscreen() {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      await el.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  }

  async function togglePiP() {
    const vid = videoRef.current;
    if (!vid || !document.pictureInPictureEnabled) return;
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else {
      await vid.requestPictureInPicture();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.key.toLowerCase() === 'm') {
      toggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      void toggleFullscreen();
    } else if (e.code === 'ArrowRight' && videoRef.current) {
      videoRef.current.currentTime = Math.min(duration, videoRef.current.currentTime + 5);
    } else if (e.code === 'ArrowLeft' && videoRef.current) {
      videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 5);
    }
  }

  const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;
  const bufferedPercent = duration > 0 ? (buffered / duration) * 100 : 0;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseMove={revealControls}
      onTouchStart={revealControls}
      className="group relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black focus:outline-none"
      aria-label={`Video player: ${title}`}
    >
      <video
        ref={videoRef}
        src={activeSrc}
        poster={poster}
        playsInline
        preload="metadata"
        controlsList="nodownload noplaybackrate"
        disablePictureInPicture={false}
        onContextMenu={(e) => e.preventDefault()}
        onClick={togglePlay}
        onPlay={() => {
          setPlaying(true);
          if (!playedOnceRef.current) {
            playedOnceRef.current = true;
            onFirstPlay?.();
          }
          revealControls();
        }}
        onPause={() => {
          setPlaying(false);
          setControlsVisible(true);
        }}
        onTimeUpdate={() => {
          const vid = videoRef.current;
          if (!vid) return;
          setCurrentTime(vid.currentTime);
          if (vid.buffered.length > 0) {
            setBuffered(vid.buffered.end(vid.buffered.length - 1));
          }
        }}
        onLoadedMetadata={() => {
          if (videoRef.current) {
            setDuration(videoRef.current.duration || 0);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setControlsVisible(true);
        }}
        className="h-full w-full cursor-pointer object-contain"
      />

      {/* Center Play Overlay when paused */}
      {!playing && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#FF5C00] text-black shadow-lg shadow-[#FF5C00]/30 transition-transform hover:scale-105 hover:bg-[#FF7020]"
        >
          <Play className="ml-1 h-7 w-7 fill-current" />
        </button>
      )}

      {/* Control Bar */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pb-3 pt-10 transition-opacity duration-200 sm:px-5 sm:pb-4 ${
          controlsVisible || !playing ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        {/* Scrubber Track */}
        <div className="relative mb-2.5 flex h-5 items-center">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-white/30"
              style={{ width: `${bufferedPercent}%` }}
            />
            <div
              className="relative h-full rounded-full bg-[#FF5C00]"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={currentTime}
            onChange={handleSeek}
            aria-label="Seek timeline"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </div>

        {/* Bottom Buttons Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
            >
              {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 fill-current" />}
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
              >
                {muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={handleVolumeChange}
                aria-label="Volume"
                className="hidden w-20 accent-[#FF5C00] sm:block"
              />
            </div>

            <span className="font-mono text-xs tabular-nums text-slate-200 sm:text-sm">
              {formatDuration(currentTime)} <span className="text-slate-500">/</span> {formatDuration(duration)}
            </span>
          </div>

          <div className="relative flex items-center gap-1 sm:gap-2">
            {/* Speed Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((m) => (m === 'speed' ? 'none' : 'speed'))}
                className="inline-flex h-9 items-center rounded-lg px-2.5 font-mono text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                {playbackRate}x
              </button>
              {menuOpen === 'speed' && (
                <div className="absolute bottom-11 right-0 z-20 w-28 rounded-lg border border-white/10 bg-[#0B0E14] p-1 shadow-xl">
                  {SPEED_OPTIONS.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => selectSpeed(rate)}
                      className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 font-mono text-xs ${
                        playbackRate === rate
                          ? 'bg-[#FF5C00] text-black font-bold'
                          : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span>{rate}x</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Quality Selector (when multiple variants exist) */}
            {variants.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((m) => (m === 'quality' ? 'none' : 'quality'))}
                  className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  <Settings className="h-4 w-4" />
                  <span className="hidden sm:inline">{activeQuality}</span>
                </button>
                {menuOpen === 'quality' && (
                  <div className="absolute bottom-11 right-0 z-20 w-36 rounded-lg border border-white/10 bg-[#0B0E14] p-1 shadow-xl">
                    <button
                      type="button"
                      onClick={() => selectQuality('Original', src)}
                      className={`flex w-full items-center rounded-md px-2.5 py-1.5 text-xs ${
                        activeQuality === 'Original'
                          ? 'bg-[#FF5C00] text-black font-bold'
                          : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      Original
                    </button>
                    {variants.map((v) => (
                      <button
                        key={v.label}
                        type="button"
                        onClick={() => selectQuality(v.label, v.streamUrl)}
                        className={`flex w-full items-center rounded-md px-2.5 py-1.5 text-xs ${
                          activeQuality === v.label
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={togglePiP}
              aria-label="Picture in Picture"
              className="hidden h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10 sm:inline-flex"
            >
              <PictureInPicture2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
            >
              {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
