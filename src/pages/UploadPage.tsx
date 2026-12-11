import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Film,
  Image as ImageIcon,
  Pause,
  Play,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { ID } from 'appwrite';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import {
  ResumableAppwriteUploader,
  UploadProgressState,
  uploadThumbnailToAppwrite,
} from '../lib/chunkedUploader';
import { formatBytes, formatDuration, getShareUrl } from '../lib/format';
import { FolderDoc, VideoDoc, VideoVisibility } from '../types/vidora';

export function UploadPage() {
  const { config, profile, refreshProfile } = useAuth();
  const uploaderRef = useRef<ResumableAppwriteUploader | null>(null);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<VideoVisibility>('unlisted');
  const [folderId, setFolderId] = useState('');
  const [folders, setFolders] = useState<FolderDoc[]>([]);

  const [progress, setProgress] = useState<UploadProgressState>({
    phase: 'idle',
    bytesUploaded: 0,
    totalBytes: 0,
    percent: 0,
    speedBps: 0,
    currentChunk: 0,
    totalChunks: 0,
  });

  const [error, setError] = useState('');
  const [completedVideo, setCompletedVideo] = useState<VideoDoc | null>(null);
  const [copied, setCopied] = useState(false);

  const activeUploadCtx = useRef<{
    fileId: string;
    uploadToken: string;
    thumbnailId: string;
  } | null>(null);

  useEffect(() => {
    if (config?.configured && config?.schemaReady) {
      apiFetch<{ folders: FolderDoc[] }>('/api/dashboard')
        .then((d) => setFolders(d.folders || []))
        .catch(() => {});
    }
  }, [config]);

  function handleSelectVideo(file: File | null) {
    setError('');
    setCompletedVideo(null);
    setVideoFile(file);
    if (!file) {
      setVideoDuration(0);
      return;
    }
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }

    // Extract video duration safely in browser
    const objectUrl = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      setVideoDuration(Number.isFinite(probe.duration) ? Math.round(probe.duration) : 0);
      URL.revokeObjectURL(objectUrl);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(objectUrl);
    };
    probe.src = objectUrl;
  }

  async function finalizeAfterUpload(fileId: string, uploadToken: string, thumbnailId: string) {
    setProgress((p) => ({ ...p, phase: 'finalizing', percent: 100 }));
    const res = await apiFetch<{ video: VideoDoc }>('/api/videos/finalize', {
      method: 'POST',
      body: JSON.stringify({
        fileId,
        uploadToken,
        title: title.trim(),
        description: description.trim(),
        visibility,
        folderId,
        thumbnailId,
        duration: videoDuration,
      }),
    });
    setCompletedVideo(res.video);
    setProgress((p) => ({ ...p, phase: 'completed', percent: 100 }));
    await refreshProfile();
  }

  async function handleStartUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!videoFile) {
      setError('Please choose a video file first.');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a video title.');
      return;
    }
    if (!config?.configured || !config?.schemaReady) {
      setError('Cloud upload service is unavailable right now. Please try again shortly.');
      return;
    }
    if (config.maxFileSizeBytes && config.maxFileSizeBytes > 0 && videoFile.size > config.maxFileSizeBytes) {
      const limitMb = Math.round(config.maxFileSizeBytes / (1024 * 1024));
      setError(`This video (${formatBytes(videoFile.size)}) exceeds the current per-file limit of ${limitMb} MB. Please choose a clip under ${limitMb} MB.`);
      return;
    }

    setError('');
    setProgress({
      phase: 'preparing',
      bytesUploaded: 0,
      totalBytes: videoFile.size,
      percent: 0,
      speedBps: 0,
      currentChunk: 0,
      totalChunks: Math.max(1, Math.ceil(videoFile.size / (5 * 1024 * 1024))),
    });

    try {
      const generatedFileId = ID.unique();
      const prep = await apiFetch<{ uploadToken: string; fileId: string; bucketId: string }>(
        '/api/videos/prepare-upload',
        {
          method: 'POST',
          body: JSON.stringify({
            fileId: generatedFileId,
            fileSize: videoFile.size,
            mimeType: videoFile.type || 'video/mp4',
          }),
        }
      );

      let thumbnailId = '';
      if (thumbFile) {
        thumbnailId = await uploadThumbnailToAppwrite(thumbFile);
      }

      activeUploadCtx.current = {
        fileId: prep.fileId,
        uploadToken: prep.uploadToken,
        thumbnailId,
      };

      const uploader = new ResumableAppwriteUploader({
        file: videoFile,
        bucketId: prep.bucketId,
        fileId: prep.fileId,
        endpoint: config.endpoint,
        projectId: config.projectId,
        onProgress: (nextState) => setProgress(nextState),
      });
      uploaderRef.current = uploader;

      const uploadedId = await uploader.start();
      await finalizeAfterUpload(uploadedId, prep.uploadToken, thumbnailId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      if (msg === 'UPLOAD_PAUSED') return;
      setError(msg);
      setProgress((p) => ({ ...p, phase: p.phase === 'cancelled' ? 'cancelled' : 'error', error: msg }));
    }
  }

  function handlePause() {
    uploaderRef.current?.pause();
  }

  async function handleResume() {
    const uploader = uploaderRef.current;
    const ctx = activeUploadCtx.current;
    if (!uploader || !ctx) return;
    setError('');
    try {
      const uploadedId = await uploader.resume();
      await finalizeAfterUpload(uploadedId, ctx.uploadToken, ctx.thumbnailId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Resume failed.';
      if (msg === 'UPLOAD_PAUSED') return;
      setError(msg);
      setProgress((p) => ({ ...p, phase: p.phase === 'cancelled' ? 'cancelled' : 'error', error: msg }));
    }
  }

  function handleCancel() {
    uploaderRef.current?.cancel();
    uploaderRef.current = null;
    activeUploadCtx.current = null;
    setProgress({
      phase: 'cancelled',
      bytesUploaded: 0,
      totalBytes: 0,
      percent: 0,
      speedBps: 0,
      currentChunk: 0,
      totalChunks: 0,
    });
  }

  const isBusy =
    progress.phase === 'preparing' ||
    progress.phase === 'uploading' ||
    progress.phase === 'paused' ||
    progress.phase === 'finalizing';

  const availableSpace = profile
    ? Math.max(0, profile.storage_limit - profile.storage_used)
    : 0;

  return (
    <AppShell
      title="Upload Video"
      breadcrumb="Workspace / Chunked Ingestion"
      action={
        <Link
          to="/dashboard"
          className="inline-flex min-h-[40px] items-center rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5"
        >
          Back to Library
        </Link>
      }
    >
      <div className="mx-auto max-w-3xl space-y-6">
        {profile && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0B0E14] px-5 py-3.5 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <span>Available Space:</span>
              <span className="font-mono font-semibold tabular-nums text-blue-400">
                {formatBytes(availableSpace)}
              </span>
              <span className="text-slate-500">({profile.plan_name} plan)</span>
            </div>
            <Link to="/storage" className="font-semibold text-blue-400 hover:text-blue-300">
              Upgrade Storage
            </Link>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-sm text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        {completedVideo ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-[#0B0E14] p-8">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-7 w-7 text-emerald-400" />
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Upload Complete &amp; Stream Ready
                </h2>
                <p className="text-sm text-slate-400">
                  Stored securely in VIDORA Cloud Vault ({formatBytes(completedVideo.file_size)}).
                </p>
              </div>
            </div>

            <div className="mt-6 rounded-xl border border-white/10 bg-[#050608] p-4">
              <p className="text-xs font-medium text-slate-400">Shareable Watch URL</p>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  type="text"
                  readOnly
                  value={getShareUrl(completedVideo.$id)}
                  className="flex-1 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 font-mono text-xs text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(getShareUrl(completedVideo.$id));
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to={`/watch/${completedVideo.$id}`}
                className="inline-flex min-h-[42px] items-center rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Open Watch Page
              </Link>
              <button
                type="button"
                onClick={() => {
                  setCompletedVideo(null);
                  setVideoFile(null);
                  setThumbFile(null);
                  setTitle('');
                  setDescription('');
                  setProgress({
                    phase: 'idle',
                    bytesUploaded: 0,
                    totalBytes: 0,
                    percent: 0,
                    speedBps: 0,
                    currentChunk: 0,
                    totalChunks: 0,
                  });
                }}
                className="inline-flex min-h-[42px] items-center rounded-lg border border-white/15 px-5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5"
              >
                Upload Another Video
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleStartUpload}
            className="space-y-6 rounded-2xl border border-white/[0.08] bg-[#0B0E14] p-6 sm:p-8"
          >
            {/* Video File Picker */}
            <div>
              <label className="block text-xs font-medium text-slate-300">Video File</label>
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!isBusy && e.dataTransfer.files?.[0]) {
                    handleSelectVideo(e.dataTransfer.files[0]);
                  }
                }}
                className="mt-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/20 bg-[#050608] px-6 py-10 text-center transition-colors hover:border-blue-500/60"
              >
                <UploadCloud className="h-8 w-8 text-blue-400" />
                {videoFile ? (
                  <div className="mt-3 space-y-1">
                    <p className="text-sm font-semibold text-white">{videoFile.name}</p>
                    <p className="font-mono text-xs tabular-nums text-slate-400">
                      {formatBytes(videoFile.size)}
                      {videoDuration > 0 ? ` · ${formatDuration(videoDuration)}` : ''}
                      {` · ${Math.max(1, Math.ceil(videoFile.size / (5 * 1024 * 1024)))} chunks`}
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 space-y-1">
                    <p className="text-sm font-medium text-slate-200">
                      Drag and drop video file here, or click to browse
                    </p>
                    <p className="text-xs text-slate-500">
                      MP4, WebM, MOV, MKV, or AVI · 5 MB resumable chunks
                      {config?.maxFileSizeBytes && config.maxFileSizeBytes > 0
                        ? ` · Max ${formatBytes(config.maxFileSizeBytes, 0)} per file`
                        : ''}
                    </p>
                  </div>
                )}
                <input
                  type="file"
                  disabled={isBusy}
                  accept="video/mp4,video/webm,video/quicktime,video/x-matroska,video/x-msvideo"
                  onChange={(e) => handleSelectVideo(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>

            {/* Metadata Fields */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Video Title</label>
                <input
                  type="text"
                  required
                  disabled={isBusy}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Product Release Keynote — Cut 04"
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Description</label>
                <textarea
                  rows={3}
                  disabled={isBusy}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Notes for viewers or reviewers..."
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Privacy &amp; Sharing</label>
                  <select
                    disabled={isBusy}
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as VideoVisibility)}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="unlisted">Unlisted (Anyone with link)</option>
                    <option value="public">Public (Shareable link)</option>
                    <option value="private">Private (Only your account)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300">Folder</label>
                  <select
                    disabled={isBusy}
                    value={folderId}
                    onChange={(e) => setFolderId(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Unfiled</option>
                    {folders.map((f) => (
                      <option key={f.$id} value={f.folder_id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Custom Thumbnail (optional · JPEG, PNG, WebP)
                </label>
                <div className="mt-1.5 flex items-center gap-3 rounded-lg border border-white/10 bg-[#050608] px-3.5 py-2.5">
                  <ImageIcon className="h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    type="file"
                    disabled={isBusy}
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1 file:text-xs file:font-medium file:text-white"
                  />
                </div>
              </div>
            </div>

            {/* Active Upload Progress Bar & Controls */}
            {progress.phase !== 'idle' && (
              <div className="rounded-xl border border-white/10 bg-[#050608] p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium capitalize text-white">
                    {progress.phase === 'preparing' && 'Validating storage quota...'}
                    {progress.phase === 'uploading' &&
                      `Uploading chunk ${progress.currentChunk + 1} of ${progress.totalChunks}`}
                    {progress.phase === 'paused' && 'Upload paused'}
                    {progress.phase === 'finalizing' && 'Verifying file & creating watch link...'}
                    {progress.phase === 'cancelled' && 'Upload cancelled'}
                    {progress.phase === 'error' && 'Upload interrupted'}
                  </span>
                  <span className="font-mono tabular-nums text-blue-400">{progress.percent}%</span>
                </div>

                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      progress.phase === 'paused'
                        ? 'bg-amber-500'
                        : progress.phase === 'error' || progress.phase === 'cancelled'
                        ? 'bg-red-500'
                        : 'bg-blue-500'
                    }`}
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="font-mono tabular-nums">
                    {formatBytes(progress.bytesUploaded)} / {formatBytes(progress.totalBytes)}
                  </span>
                  {progress.speedBps > 0 && progress.phase === 'uploading' && (
                    <span className="font-mono tabular-nums">
                      {formatBytes(progress.speedBps)}/s
                    </span>
                  )}
                </div>

                {progress.phase === 'error' && progress.error && (
                  <p className="mt-3 rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200">
                    {progress.error}
                  </p>
                )}

                {(progress.phase === 'uploading' || progress.phase === 'paused') && (
                  <div className="mt-4 flex items-center gap-2">
                    {progress.phase === 'uploading' ? (
                      <button
                        type="button"
                        onClick={handlePause}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/5"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        <span>Pause</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleResume}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>Resume</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleCancel}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/10"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 border-t border-white/[0.08] pt-5">
              <button
                type="submit"
                disabled={isBusy || !videoFile}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
              >
                <Film className="h-4 w-4" />
                <span>{isBusy ? 'Uploading...' : 'Start Upload'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
