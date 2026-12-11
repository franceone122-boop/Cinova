import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Film,
  FolderPlus,
  Link2Off,
  Loader2,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import { uploadThumbnailToAppwrite } from '../lib/chunkedUploader';
import { formatBytes, formatDate, getShareUrl } from '../lib/format';
import {
  FolderDoc,
  NotificationDoc,
  SubscriptionDoc,
  UserProfile,
  VideoDoc,
  VideoVisibility,
} from '../types/vidora';

interface DashboardResponse {
  profile: UserProfile;
  stats: {
    totalVideos: number;
    totalViews: number;
    storageUsed: number;
    storageLimit: number;
  };
  videos: VideoDoc[];
  folders: FolderDoc[];
  subscription: SubscriptionDoc | null;
  notifications: NotificationDoc[];
}

export function DashboardPage() {
  const { config, profile, refreshProfile } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string>('all');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | VideoVisibility>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Folder creation
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  // Edit modal
  const [editingVideo, setEditingVideo] = useState<VideoDoc | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editVisibility, setEditVisibility] = useState<VideoVisibility>('unlisted');
  const [editFolderId, setEditFolderId] = useState('');
  const [editSharingDisabled, setEditSharingDisabled] = useState(false);
  const [editThumbFile, setEditThumbFile] = useState<File | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardResponse>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (config?.configured && config?.schemaReady) {
      void loadDashboard();
    } else if (config) {
      setLoading(false);
    }
  }, [config, loadDashboard]);

  const filteredVideos = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.videos.filter((v) => {
      if (selectedFolder === 'unfiled' && v.folder_id) return false;
      if (selectedFolder !== 'all' && selectedFolder !== 'unfiled' && v.folder_id !== selectedFolder) {
        return false;
      }
      if (visibilityFilter !== 'all' && v.visibility !== visibilityFilter) return false;
      if (q && !v.title.toLowerCase().includes(q) && !(v.description || '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data, search, selectedFolder, visibilityFilter]);

  function openEditModal(video: VideoDoc) {
    setEditingVideo(video);
    setEditTitle(video.title);
    setEditDesc(video.description || '');
    setEditVisibility(video.visibility);
    setEditFolderId(video.folder_id || '');
    setEditSharingDisabled(Boolean(video.sharing_disabled));
    setEditThumbFile(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingVideo) return;
    setSavingEdit(true);
    try {
      let thumbId = editingVideo.thumbnail_id || '';
      if (editThumbFile) {
        thumbId = await uploadThumbnailToAppwrite(editThumbFile);
      }
      await apiFetch(`/api/videos/${editingVideo.$id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          description: editDesc,
          visibility: editVisibility,
          folder_id: editFolderId,
          sharing_disabled: editSharingDisabled,
          thumbnail_id: thumbId,
        }),
      });
      setEditingVideo(null);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update video.');
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleSharing(video: VideoDoc) {
    try {
      await apiFetch(`/api/videos/${video.$id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sharing_disabled: !video.sharing_disabled }),
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle sharing.');
    }
  }

  async function handleDeleteVideo(videoId: string) {
    setDeletingId(videoId);
    try {
      await apiFetch(`/api/videos/${videoId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await Promise.all([loadDashboard(), refreshProfile()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete video.');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setCreatingFolder(true);
    try {
      await apiFetch('/api/folders', {
        method: 'POST',
        body: JSON.stringify({ name: newFolderName.trim() }),
      });
      setNewFolderName('');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create folder.');
    } finally {
      setCreatingFolder(false);
    }
  }

  async function handleDeleteFolder(folderId: string) {
    try {
      await apiFetch(`/api/folders/${folderId}`, { method: 'DELETE' });
      if (selectedFolder === folderId) setSelectedFolder('all');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete folder.');
    }
  }

  async function handleMarkNotificationsRead() {
    await apiFetch('/api/notifications/read', { method: 'POST' }).catch(() => {});
    await loadDashboard();
  }

  function handleCopyLink(videoId: string) {
    const url = getShareUrl(videoId);
    void navigator.clipboard.writeText(url);
    setCopiedId(videoId);
    window.setTimeout(() => setCopiedId((prev) => (prev === videoId ? null : prev)), 2000);
  }

  const availableBytes = data
    ? Math.max(0, data.stats.storageLimit - data.stats.storageUsed)
    : 0;

  return (
    <AppShell
      title="Creator Dashboard"
      breadcrumb="Workspace / Overview"
      action={
        <Link
          to="/upload"
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
        >
          <UploadCloud className="h-4 w-4" />
          <span>Upload Video</span>
        </Link>
      }
    >
      {error && (
        <div className="mb-6 rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-sm text-red-200">
          {error}
        </div>
      )}

      {config && (!config.configured || !config.schemaReady) && (
        <div className="mb-6 rounded-xl border border-blue-500/30 bg-blue-950/30 p-6">
          <h2 className="font-display text-lg font-semibold text-white">
            Workspace Initialization Pending
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            Cloud storage and media library services are being initialized. Please try again shortly.
          </p>
          {profile?.role === 'admin' && (
            <Link
              to="/setup"
              className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
            >
              Open System Setup
            </Link>
          )}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-white/[0.08] bg-[#0B0E14]" />
          ))}
        </div>
      ) : data ? (
        <div className="space-y-8">
          {/* KPI Strip */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14] p-5">
              <p className="text-xs text-slate-400">Uploaded Videos</p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-white">
                {data.stats.totalVideos}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14] p-5">
              <p className="text-xs text-slate-400">Storage Used</p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-white">
                {formatBytes(data.stats.storageUsed)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14] p-5">
              <p className="text-xs text-slate-400">Available Storage</p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-blue-400">
                {formatBytes(availableBytes)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14] p-5">
              <p className="text-xs text-slate-400">Total Video Views</p>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-white">
                {data.stats.totalViews.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14] p-5">
              <p className="text-xs text-slate-400">Current Plan</p>
              <p className="mt-2 font-display text-2xl font-bold text-white">
                {data.profile.plan_name}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.subscription
                  ? `Renews ${formatDate(data.subscription.expires_at)}`
                  : `${formatBytes(data.stats.storageLimit, 0)} quota`}
              </p>
            </div>
          </section>

          {/* Unread Notifications Banner */}
          {data.notifications.some((n) => !n.is_read) && (
            <section className="rounded-xl border border-blue-500/30 bg-blue-950/20 p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Bell className="h-4 w-4 text-blue-400" />
                  <p className="text-sm font-medium text-white">
                    {data.notifications.find((n) => !n.is_read)?.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleMarkNotificationsRead}
                  className="text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  Mark read
                </button>
              </div>
              <p className="mt-1 pl-6 text-xs text-slate-300">
                {data.notifications.find((n) => !n.is_read)?.message}
              </p>
            </section>
          )}

          {/* Folder Bar + Search + Visibility Tabs */}
          <section className="space-y-4">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search videos by title or description..."
                  className="w-full rounded-lg border border-white/10 bg-[#0B0E14] py-2 pl-9 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-white/10 bg-[#0B0E14] p-1">
                  {(['all', 'public', 'unlisted', 'private'] as const).map((vis) => (
                    <button
                      key={vis}
                      type="button"
                      onClick={() => setVisibilityFilter(vis)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                        visibilityFilter === vis
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {vis}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Folders Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/[0.08] py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedFolder('all')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    selectedFolder === 'all'
                      ? 'bg-white/10 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All Videos ({data.videos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFolder('unfiled')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    selectedFolder === 'unfiled'
                      ? 'bg-white/10 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Unfiled
                </button>
                {data.folders.map((folder) => (
                  <div key={folder.$id} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setSelectedFolder(folder.folder_id)}
                      className={`rounded-l-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        selectedFolder === folder.folder_id
                          ? 'bg-blue-600/20 text-blue-300'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {folder.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFolder(folder.folder_id)}
                      title={`Delete folder ${folder.name}`}
                      className="rounded-r-md px-1.5 py-1.5 text-xs text-slate-500 hover:text-red-400"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={handleCreateFolder} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="New folder name"
                  className="w-40 rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={creatingFolder || !newFolderName.trim()}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5 disabled:opacity-50"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </form>
            </div>
          </section>

          {/* Videos Grid */}
          {filteredVideos.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B0E14] px-6 py-16 text-center">
              <Film className="mx-auto h-10 w-10 text-slate-600" />
              <h2 className="mt-4 font-display text-lg font-semibold text-white">
                {data.videos.length === 0 ? 'No videos uploaded yet' : 'No matching videos'}
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                {data.videos.length === 0
                  ? 'Upload your first MP4, MOV, or WebM video to generate an instant watch link.'
                  : 'Try clearing your search query or switching folders.'}
              </p>
              <Link
                to="/upload"
                className="mt-6 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Plus className="h-4 w-4" />
                <span>Upload Video</span>
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filteredVideos.map((video) => {
                const isCopied = copiedId === video.$id;
                const folderName = data.folders.find((f) => f.folder_id === video.folder_id)?.name;
                return (
                  <article
                    key={video.$id}
                    className="flex flex-col justify-between overflow-hidden rounded-xl border border-white/[0.08] bg-[#0B0E14] transition-colors hover:border-white/20"
                  >
                    <div>
                      <Link
                        to={`/watch/${video.$id}`}
                        className="relative block aspect-video w-full overflow-hidden bg-black"
                      >
                        {video.thumbnail_id ? (
                          <img
                            src={`/api/thumbnails/${video.thumbnail_id}`}
                            alt={video.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#0F172A] to-[#050608] px-4 text-center">
                            <Film className="h-8 w-8 text-blue-500/70" />
                            <span className="mt-2 line-clamp-1 text-xs text-slate-400">
                              {video.title}
                            </span>
                          </div>
                        )}
                      </Link>

                      <div className="p-4">
                        <Link
                          to={`/watch/${video.$id}`}
                          className="line-clamp-1 font-display text-base font-semibold text-white hover:text-blue-400"
                        >
                          {video.title}
                        </Link>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                          <span className="capitalize">{video.visibility}</span>
                          {video.sharing_disabled && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-400">Link disabled</span>
                            </>
                          )}
                          {folderName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{folderName}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{video.views_count} views</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{formatBytes(video.file_size)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCopyLink(video.$id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-300 hover:bg-white/5 hover:text-white"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              <span className="text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>
                        <Link
                          to={`/watch/${video.$id}`}
                          title="Open Watch Page"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/5 hover:text-white"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleSharing(video)}
                          title={video.sharing_disabled ? 'Enable share link' : 'Disable share link'}
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/5 ${
                            video.sharing_disabled ? 'text-amber-400' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <Link2Off className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(video)}
                          title="Edit video details"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-white/5 hover:text-white"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {confirmDeleteId === video.$id ? (
                          <button
                            type="button"
                            disabled={deletingId === video.$id}
                            onClick={() => handleDeleteVideo(video.$id)}
                            className="inline-flex h-8 items-center rounded-md bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-500"
                          >
                            {deletingId === video.$id ? '...' : 'Confirm'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(video.$id)}
                            title="Delete video"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Edit Video Modal */}
      {editingVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0B0E14] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Edit Video Details</h2>
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300">Title</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3.5 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Description</label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3.5 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Visibility</label>
                  <select
                    value={editVisibility}
                    onChange={(e) => setEditVisibility(e.target.value as VideoVisibility)}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted (Share link)</option>
                    <option value="private">Private (Owner only)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300">Folder</label>
                  <select
                    value={editFolderId}
                    onChange={(e) => setEditFolderId(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#050608] px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Unfiled</option>
                    {data?.folders.map((f) => (
                      <option key={f.$id} value={f.folder_id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Replace Thumbnail (optional)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setEditThumbFile(e.target.files?.[0] || null)}
                  className="mt-1.5 block w-full text-xs text-slate-400 file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-white/20"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={editSharingDisabled}
                  onChange={(e) => setEditSharingDisabled(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#050608] accent-blue-600"
                />
                <span>Disable external share link access</span>
              </label>

              <div className="flex justify-end gap-3 border-t border-white/[0.08] pt-4">
                <button
                  type="button"
                  onClick={() => setEditingVideo(null)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{savingEdit ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
