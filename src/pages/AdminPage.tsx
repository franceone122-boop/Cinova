import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clapperboard,
  CreditCard,
  Crown,
  ExternalLink,
  Eye,
  Film,
  Globe,
  HardDrive,
  History,
  Home,
  LayoutDashboard,
  LayoutGrid,
  ListVideo,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Shield,
  Sliders,
  Star,
  Tag,
  Trash2,
  Tv,
  Upload,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { RwaLogo } from '../components/RwaLogo';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import { ResumableAppwriteUploader, uploadThumbnailToAppwrite } from '../lib/chunkedUploader';
import { formatBytes, formatDateTime, formatRwf, isVipActive } from '../lib/format';
import {
  CatalogItemDoc,
  EpisodeDoc,
  MomoDepositDoc,
  PayoutRequestDoc,
  PublicSiteSettings,
  SupportMessageDoc,
  UserProfile,
  VideoDoc,
  VipPlanDoc,
} from '../types/vidora';

type AdminTab =
  | 'dashboard'
  | 'finance_manager'
  | 'finance_history'
  | 'home_sections'
  | 'mega_storage'
  | 'movies'
  | 'series'
  | 'episodes'
  | 'affiliate_manager'
  | 'categories'
  | 'countries'
  | 'translators'
  | 'support_messages'
  | 'users'
  | 'vip_plans'
  | 'footer_settings'
  | 'settings';

interface AdminCinemaPayload {
  metrics: {
    momoDepositsCount: number;
    pendingMomoCount: number;
    payoutRequestsCount: number;
    supportMessagesCount: number;
    totalRevenueRwf: number;
    walletLiabilitiesRwf: number;
    affiliateBalancesRwf: number;
    totalMovies: number;
    totalSeries: number;
    activeUsers: number;
    onlineCount: number;
  };
  users: UserProfile[];
  recentSignups: UserProfile[];
  topWalletHolders: UserProfile[];
  deposits: MomoDepositDoc[];
  payouts: PayoutRequestDoc[];
  supportMessages: SupportMessageDoc[];
  movies: VideoDoc[];
  series: VideoDoc[];
  episodes: EpisodeDoc[];
  taxonomies: CatalogItemDoc[];
  vipPlans: VipPlanDoc[];
  settings: PublicSiteSettings & { finance_mode?: boolean; allow_registrations?: boolean; maintenance_mode?: boolean };
}

const SIDEBAR_ITEMS: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'DASHBOARD', icon: LayoutDashboard },
  { id: 'finance_manager', label: 'FINANCE MANAGER', icon: Wallet },
  { id: 'finance_history', label: 'FINANCE HISTORY', icon: History },
  { id: 'home_sections', label: 'HOME SECTIONS', icon: LayoutGrid },
  { id: 'mega_storage', label: 'MEGA STORAGE', icon: HardDrive },
  { id: 'movies', label: 'MOVIES', icon: Film },
  { id: 'series', label: 'SERIES', icon: Tv },
  { id: 'episodes', label: 'EPISODES', icon: ListVideo },
  { id: 'affiliate_manager', label: 'AFFILIATE MANAGER', icon: Share2 },
  { id: 'categories', label: 'CATEGORIES', icon: Tag },
  { id: 'countries', label: 'COUNTRIES', icon: Globe },
  { id: 'translators', label: 'TRANSLATORS', icon: Mic },
  { id: 'support_messages', label: 'SUPPORT MESSAGES', icon: MessageSquare },
  { id: 'users', label: 'USERS', icon: Users },
  { id: 'vip_plans', label: 'VIP PLANS', icon: Star },
  { id: 'footer_settings', label: 'FOOTER SETTINGS', icon: Sliders },
  { id: 'settings', label: 'SETTINGS', icon: Settings },
];

export function AdminPage() {
  const { config, profile, logout } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [data, setData] = useState<AdminCinemaPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // MoMo Modal state (Screenshot 6)
  const [momoModalOpen, setMomoModalOpen] = useState(false);
  const [momoBusinessName, setMomoBusinessName] = useState('RWACINEMA');
  const [momoMerchantCode, setMomoMerchantCode] = useState('');
  const [momoSupportPhone, setMomoSupportPhone] = useState('+250794488831');
  const [savingMomo, setSavingMomo] = useState(false);

  // Deposit Screenshot Preview Modal
  const [previewScreenshotId, setPreviewScreenshotId] = useState('');

  // Movie / Series creation state
  const [itemTitle, setItemTitle] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemCategory, setItemCategory] = useState('Action');
  const [itemCountry, setItemCountry] = useState('USA');
  const [itemTranslator, setItemTranslator] = useState('Rocky Kimomo');
  const [itemSection, setItemSection] = useState('Filime Zigezweho');
  const [itemYear, setItemYear] = useState('2026');
  const [itemIsVip, setItemIsVip] = useState(false);
  const [itemVideoUrl, setItemVideoUrl] = useState('');
  const [itemPosterUrl, setItemPosterUrl] = useState('');
  const [itemVideoFile, setItemVideoFile] = useState<File | null>(null);
  const [itemPosterFile, setItemPosterFile] = useState<File | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [creatingItem, setCreatingItem] = useState(false);

  // Episode creation state
  const [epSeriesId, setEpSeriesId] = useState('');
  const [epSeason, setEpSeason] = useState('1');
  const [epNumber, setEpNumber] = useState('1');
  const [epTitle, setEpTitle] = useState('');
  const [epVideoUrl, setEpVideoUrl] = useState('');
  const [epVideoFile, setEpVideoFile] = useState<File | null>(null);
  const [epIsVip, setEpIsVip] = useState(false);
  const [creatingEp, setCreatingEp] = useState(false);

  // Taxonomy creation
  const [newTaxName, setNewTaxName] = useState('');

  // VIP Plan creation
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanTagline, setNewPlanTagline] = useState('');
  const [newPlanDays, setNewPlanDays] = useState('30');
  const [newPlanPrice, setNewPlanPrice] = useState('5000');

  // Footer & General settings form
  const [footerForm, setFooterForm] = useState({
    footer_quote: '',
    footer_whatsapp: '',
    footer_youtube: '',
    footer_instagram: '',
    footer_tiktok: '',
    momo_support_phone: '',
    support_email: '',
  });
  const [generalForm, setGeneralForm] = useState({
    site_name: 'RwaCinema',
    allow_registrations: true,
    maintenance_mode: false,
  });

  // User balance edit
  const [editingUserId, setEditingUserId] = useState('');
  const [editWalletVal, setEditWalletVal] = useState('0');
  const [editVipDays, setEditVipDays] = useState('30');

  const loadAdminData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await apiFetch<AdminCinemaPayload>('/api/admin/cinema');
      setData(res);
      setMomoBusinessName(res.settings.momo_business_name || 'RWACINEMA');
      setMomoMerchantCode(res.settings.momo_merchant_code === 'N/A' ? '' : res.settings.momo_merchant_code || '');
      setMomoSupportPhone(res.settings.momo_support_phone || '+250794488831');
      setFooterForm({
        footer_quote: res.settings.footer_quote || '',
        footer_whatsapp: res.settings.footer_whatsapp || '',
        footer_youtube: res.settings.footer_youtube || '',
        footer_instagram: res.settings.footer_instagram || '',
        footer_tiktok: res.settings.footer_tiktok || '',
        momo_support_phone: res.settings.momo_support_phone || '',
        support_email: res.settings.support_email || '',
      });
      setGeneralForm({
        site_name: res.settings.site_name || 'RwaCinema',
        allow_registrations: res.settings.allow_registrations !== false,
        maintenance_mode: Boolean(res.settings.maintenance_mode),
      });
      if (!epSeriesId && res.series.length > 0) {
        setEpSeriesId(res.series[0].$id);
      }
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to load admin data.' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [epSeriesId]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  async function uploadVideoToCloud(file: File): Promise<{ fileId: string; fileSize: number; mimeType: string }> {
    if (!config) throw new Error('Cloud storage not configured.');
    const prep = await apiFetch<{ uploadToken: string; fileId: string; bucketId: string }>(
      '/api/videos/prepare-upload',
      {
        method: 'POST',
        body: JSON.stringify({
          fileSize: file.size,
          mimeType: file.type || 'video/mp4',
        }),
      }
    );
    const uploader = new ResumableAppwriteUploader({
      file,
      bucketId: prep.bucketId,
      fileId: prep.fileId,
      endpoint: config.endpoint,
      projectId: config.projectId,
      onProgress: (st) => setUploadPercent(st.percent),
    });
    const finalFileId = await uploader.start();
    return {
      fileId: finalFileId,
      fileSize: file.size,
      mimeType: file.type || 'video/mp4',
    };
  }

  async function handleCreateMediaItem(contentType: 'movie' | 'series', e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setCreatingItem(true);
    setUploadPercent(null);

    try {
      let fileId = 'external';
      let fileSize = 0;
      let mimeType = 'video/mp4';

      if (itemVideoFile) {
        const up = await uploadVideoToCloud(itemVideoFile);
        fileId = up.fileId;
        fileSize = up.fileSize;
        mimeType = up.mimeType;
      }

      let thumbnailId = '';
      if (itemPosterFile) {
        thumbnailId = await uploadThumbnailToAppwrite(itemPosterFile);
      }

      await apiFetch('/api/admin/cinema/items', {
        method: 'POST',
        body: JSON.stringify({
          title: itemTitle.trim(),
          description: itemDesc.trim(),
          content_type: contentType,
          category: itemCategory,
          country: itemCountry,
          translator: itemTranslator,
          home_section: itemSection,
          release_year: Number(itemYear || 2026),
          is_vip: itemIsVip,
          file_id: fileId,
          file_size: fileSize,
          mime_type: mimeType,
          video_url: itemVideoUrl.trim(),
          thumbnail_id: thumbnailId,
          poster_url: itemPosterUrl.trim(),
          visibility: 'public',
        }),
      });

      setItemTitle('');
      setItemDesc('');
      setItemVideoUrl('');
      setItemPosterUrl('');
      setItemVideoFile(null);
      setItemPosterFile(null);
      setUploadPercent(null);
      setNotice({
        type: 'ok',
        text: `${contentType === 'series' ? 'Series' : 'Filime'} yashyizweho neza!`,
      });
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Byanze kongeramo.' });
    } finally {
      setCreatingItem(false);
    }
  }

  async function handleDeleteMediaItem(id: string) {
    try {
      await apiFetch(`/api/videos/${id}`, { method: 'DELETE' });
      setNotice({ type: 'ok', text: 'Byasibwe neza.' });
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gusiba byanze.' });
    }
  }

  async function handleToggleItemVip(item: VideoDoc) {
    try {
      await apiFetch(`/api/admin/cinema/items/${item.$id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_vip: !item.is_vip }),
      });
      await loadAdminData(true);
    } catch {
      // ignore
    }
  }

  async function handleCreateEpisode(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setCreatingEp(true);
    setUploadPercent(null);
    try {
      let fileId = '';
      if (epVideoFile) {
        const up = await uploadVideoToCloud(epVideoFile);
        fileId = up.fileId;
      }
      await apiFetch('/api/admin/cinema/episodes', {
        method: 'POST',
        body: JSON.stringify({
          series_id: epSeriesId,
          season_number: Number(epSeason || 1),
          episode_number: Number(epNumber || 1),
          title: epTitle.trim(),
          file_id: fileId,
          video_url: epVideoUrl.trim(),
          is_vip: epIsVip,
        }),
      });
      setEpTitle('');
      setEpVideoUrl('');
      setEpVideoFile(null);
      setUploadPercent(null);
      setNotice({ type: 'ok', text: 'Episode nshya yongereweho.' });
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Byanze.' });
    } finally {
      setCreatingEp(false);
    }
  }

  async function handleReviewDeposit(depId: string, action: 'approve' | 'reject') {
    try {
      await apiFetch(`/api/admin/cinema/deposits/${depId}/review`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setNotice({
        type: 'ok',
        text: action === 'approve' ? 'Depo yemejwe kandi amafaranga yashyizwe kuri Wallet.' : 'Depo yanzwe.',
      });
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Gusuzuma depo byanze.' });
    }
  }

  async function handleSaveMomoSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingMomo(true);
    try {
      await apiFetch('/api/admin/cinema/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          momo_business_name: momoBusinessName.trim() || 'RWACINEMA',
          momo_merchant_code: momoMerchantCode.trim() || 'N/A',
          momo_support_phone: momoSupportPhone.trim(),
        }),
      });
      setMomoModalOpen(false);
      setNotice({ type: 'ok', text: 'Igenamiterere rya MoMo ryabitswe neza.' });
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Kubika byanze.' });
    } finally {
      setSavingMomo(false);
    }
  }

  async function handleToggleFinanceMode() {
    const next = !(data?.settings.finance_mode !== false);
    try {
      await apiFetch('/api/admin/cinema/settings', {
        method: 'PATCH',
        body: JSON.stringify({ finance_mode: next }),
      });
      await loadAdminData(true);
    } catch {
      // ignore
    }
  }

  async function handleAddTaxonomy(type: 'category' | 'country' | 'translator' | 'section', e: React.FormEvent) {
    e.preventDefault();
    if (!newTaxName.trim()) return;
    try {
      await apiFetch('/api/admin/cinema/taxonomies', {
        method: 'POST',
        body: JSON.stringify({ type, name: newTaxName.trim() }),
      });
      setNewTaxName('');
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Byanze.' });
    }
  }

  async function handleDeleteTaxonomy(id: string) {
    try {
      await apiFetch(`/api/admin/cinema/taxonomies/${id}`, { method: 'DELETE' });
      await loadAdminData(true);
    } catch {
      // ignore
    }
  }

  async function handleCreateVipPlan(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/cinema/vip-plans', {
        method: 'POST',
        body: JSON.stringify({
          name: newPlanName.trim(),
          tagline: newPlanTagline.trim(),
          duration_days: Number(newPlanDays || 30),
          price_rwf: Number(newPlanPrice || 5000),
          features: JSON.stringify(['Filime na Series zose za VIP', 'HD Streaming']),
        }),
      });
      setNewPlanName('');
      setNewPlanTagline('');
      setNotice({ type: 'ok', text: 'VIP Plan nshya yongereweho.' });
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Byanze.' });
    }
  }

  async function handleSaveUserWalletAndVip(userId: string) {
    const exp = new Date();
    exp.setDate(exp.getDate() + Math.max(1, Number(editVipDays || 30)));
    try {
      await apiFetch(`/api/admin/cinema/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          wallet_balance: Number(editWalletVal || 0),
          vip_expires_at: Number(editVipDays) > 0 ? exp.toISOString() : '',
          vip_plan_name: Number(editVipDays) > 0 ? 'Admin VIP' : '',
        }),
      });
      setEditingUserId('');
      setNotice({ type: 'ok', text: 'Konti y’umukoresha yavuguruwe.' });
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Byanze.' });
    }
  }

  async function handleSaveSettingsGroup(payload: Record<string, unknown>) {
    try {
      await apiFetch('/api/admin/cinema/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setNotice({ type: 'ok', text: 'Igenamiterere ryabitswe neza.' });
      await loadAdminData(true);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Kubika byanze.' });
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  const activeLabel = SIDEBAR_ITEMS.find((s) => s.id === tab)?.label || 'ADMIN';
  const adminName = (profile?.name || 'ADMIN').toUpperCase();
  const adminInitial = (adminName[0] || 'F').toUpperCase();

  const categories = (data?.taxonomies || []).filter((t) => t.type === 'category');
  const countries = (data?.taxonomies || []).filter((t) => t.type === 'country');
  const translators = (data?.taxonomies || []).filter((t) => t.type === 'translator');
  const sections = (data?.taxonomies || []).filter((t) => t.type === 'section');

  return (
    <div className="flex min-h-screen bg-black text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/80 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar (matching Screenshot 3 & 10) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-white/[0.06] bg-[#06070B] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/[0.06] px-5">
          <RwaLogo />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="text-slate-400 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[11px] font-bold tracking-wider transition-colors ${
                  active
                    ? 'bg-[#FF5C00] text-black font-extrabold'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-white/[0.06] p-3">
          <Link
            to="/"
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[11px] font-bold tracking-wider text-slate-300 hover:bg-white/[0.04]"
          >
            <Home className="h-4 w-4" />
            <span>HOME</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[11px] font-bold tracking-wider text-red-500 hover:bg-red-500/10"
          >
            <LogOut className="h-4 w-4" />
            <span>LOGOUT</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Admin Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-white/[0.06] bg-black/95 px-4 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Menu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>INYUMA</span>
            </Link>
            <span className="hidden text-[11px] font-bold uppercase tracking-wider text-slate-600 sm:inline">
              ADMINISTRATOR &gt; <span className="text-white">{tab === 'dashboard' ? 'ADMIN' : activeLabel}</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-[#121622] text-xs font-extrabold text-white">
                {adminInitial}
              </span>
              <span className="hidden text-[11px] font-extrabold uppercase tracking-wider text-slate-200 sm:inline">
                {adminName}
              </span>
            </div>
          </div>
        </header>

        {/* Body */}
        <main className="flex-1 p-4 sm:p-8">
          {notice && (
            <div
              className={`mb-6 flex items-center justify-between gap-3 rounded-xl border p-4 text-xs ${
                notice.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                  : 'border-red-500/30 bg-red-950/30 text-red-200'
              }`}
            >
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex min-h-[320px] items-center justify-center text-sm text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#FF5C00]" />
              Birimo gufungura Admin Dashboard...
            </div>
          ) : (
            <>
              {/* 1. DASHBOARD (ADMIN OVERVIEW - Screenshot 10) */}
              {tab === 'dashboard' && data && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-white">
                        ADMIN OVERVIEW
                      </h1>
                      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        SITE PERFORMANCE AND TASKS (LIVE).
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => loadAdminData(true)}
                        disabled={refreshing}
                        className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#0A0B0F] px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-white hover:border-white/25"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                        <span>VUGURURA</span>
                      </button>
                      <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/30 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                        <Activity className="h-3.5 w-3.5" />
                        <span>{data.metrics.onlineCount} ONLINE</span>
                      </span>
                    </div>
                  </div>

                  {/* Row 1: 3 KPI Cards */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          MOMO DEPOSITS
                        </p>
                        <p className="mt-2 font-display text-3xl font-extrabold tabular-nums text-white">
                          {data.metrics.momoDepositsCount}
                        </p>
                      </div>
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-400">
                        <CreditCard className="h-5 w-5" />
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          PAYOUT REQUESTS
                        </p>
                        <p className="mt-2 font-display text-3xl font-extrabold tabular-nums text-white">
                          {data.metrics.payoutRequestsCount}
                        </p>
                      </div>
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#FF5C00]/20 bg-[#FF5C00]/10 text-[#FF5C00]">
                        <Share2 className="h-5 w-5" />
                      </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          SUPPORT MESSAGES
                        </p>
                        <p className="mt-2 font-display text-3xl font-extrabold tabular-nums text-white">
                          {data.metrics.supportMessagesCount}
                        </p>
                      </div>
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-500/20 bg-blue-500/10 text-blue-400">
                        <MessageSquare className="h-5 w-5" />
                      </div>
                    </div>
                  </div>

                  {/* Row 2: 3 Revenue/Liabilities KPI Cards */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div className="flex items-start justify-between rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          TOTAL REVENUE
                        </p>
                        <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-white">
                          {formatRwf(data.metrics.totalRevenueRwf)}
                        </p>
                        <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                          ↗ TOTAL DEPOSIT GROWTH
                        </p>
                      </div>
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                        <Activity className="h-5 w-5" />
                      </div>
                    </div>

                    <div className="flex items-start justify-between rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          WALLET LIABILITIES
                        </p>
                        <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-white">
                          {formatRwf(data.metrics.walletLiabilitiesRwf)}
                        </p>
                        <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-blue-400">
                          ↗ TOTAL USER BALANCES
                        </p>
                      </div>
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400">
                        <Wallet className="h-5 w-5" />
                      </div>
                    </div>

                    <div className="flex items-start justify-between rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          AFFILIATE BALANCES
                        </p>
                        <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-white">
                          {formatRwf(data.metrics.affiliateBalancesRwf)}
                        </p>
                        <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-[#FF5C00]">
                          ↗ UNPAID COMMISSIONS
                        </p>
                      </div>
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF5C00]/10 text-[#FF5C00]">
                        <Share2 className="h-5 w-5" />
                      </div>
                    </div>
                  </div>

                  {/* Bottom 2 Columns */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    {/* Left: RECENT SIGNUPS */}
                    <section className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6 lg:col-span-7">
                      <h2 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white">
                        <UserPlus className="h-4 w-4 text-[#FF5C00]" />
                        <span>RECENT SIGNUPS</span>
                      </h2>

                      {data.recentSignups.length === 0 ? (
                        <div className="flex min-h-[220px] items-center justify-center text-xs font-bold uppercase tracking-wider text-slate-500">
                          NTA BAKORESHA BASHYA BARABONEKA.
                        </div>
                      ) : (
                        <div className="mt-4 divide-y divide-white/[0.06]">
                          {data.recentSignups.map((u) => (
                            <div key={u.$id} className="flex items-center justify-between py-3 text-xs">
                              <div>
                                <p className="font-bold text-white">{u.name}</p>
                                <p className="text-slate-400">{u.email}</p>
                              </div>
                              <div className="text-right">
                                <p className="font-mono font-bold text-[#FF5C00]">
                                  {formatRwf(u.wallet_balance || 0)}
                                </p>
                                <p className="text-[10px] text-slate-500">{formatDateTime(u.created_at)}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Right: SYSTEM STATUS + ACTIVE USERS + PENDING MOMO + MANAGE DEPOSITS */}
                    <div className="space-y-4 lg:col-span-5">
                      <div className="rounded-2xl border border-[#FF5C00]/30 border-l-4 border-l-[#FF5C00] bg-gradient-to-br from-[#170C05] to-[#08090D] p-5">
                        <div className="flex items-start gap-4">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FF5C00]/15 text-[#FF5C00]">
                            <Activity className="h-5 w-5" />
                          </div>
                          <div className="flex-1">
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                              SYSTEM STATUS
                            </h3>
                            <div className="mt-2.5 space-y-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                              <div className="flex justify-between">
                                <span>TOTAL MOVIES:</span>
                                <span className="font-mono text-white">{data.metrics.totalMovies}</span>
                              </div>
                              <div className="flex justify-between">
                                <span>TOTAL SERIES:</span>
                                <span className="font-mono text-white">{data.metrics.totalSeries}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-5 text-center">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            ACTIVE USERS
                          </p>
                          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-white">
                            {data.metrics.activeUsers}
                          </p>
                        </div>
                        <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-5 text-center">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            PENDING MOMO
                          </p>
                          <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-emerald-400">
                            {data.metrics.pendingMomoCount}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setTab('finance_manager')}
                        className="flex w-full items-center justify-between rounded-2xl border border-white/[0.08] bg-[#08090D] p-5 text-left transition-colors hover:border-[#FF5C00]/40"
                      >
                        <div>
                          <p className="text-xs font-extrabold uppercase tracking-wider text-white">
                            MANAGE DEPOSITS
                          </p>
                          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            REVIEW CURRENT PAYMENT REQUESTS
                          </p>
                        </div>
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-black text-slate-200">
                          <ArrowUpRight className="h-4 w-4" />
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. FINANCE MANAGER (Screenshot 8) */}
              {tab === 'finance_manager' && data && (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display text-3xl font-extrabold uppercase tracking-tight text-white">
                        FINANCE
                      </h1>
                      <p className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        FINANCIAL OVERVIEW AND USER LIABILITIES.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleToggleFinanceMode}
                        className="inline-flex items-center gap-3 rounded-xl border border-white/10 bg-[#08090D] px-4 py-2 text-[10px] font-bold uppercase tracking-wider"
                      >
                        <div className="text-left">
                          <p className="text-slate-400">FINANCE MODE</p>
                          <p className={data.settings.finance_mode !== false ? 'text-emerald-400' : 'text-red-400'}>
                            {data.settings.finance_mode !== false ? 'ENABLED' : 'DISABLED'}
                          </p>
                        </div>
                        <span
                          className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                            data.settings.finance_mode !== false ? 'bg-emerald-500 justify-end' : 'bg-slate-700 justify-start'
                          }`}
                        >
                          <span className="h-4 w-4 rounded-full bg-white" />
                        </span>
                      </button>

                      <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/30 px-4 py-2.5 text-[11px] font-bold uppercase text-emerald-400">
                        <Activity className="h-3.5 w-3.5" />
                        <span>ONLINE {data.metrics.onlineCount}</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => loadAdminData(true)}
                        aria-label="Refresh"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#08090D] text-slate-300 hover:text-white"
                      >
                        <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => setTab('finance_history')}
                        className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#08090D] px-4 py-2.5 text-[11px] font-bold uppercase text-slate-200 hover:border-white/25"
                      >
                        <History className="h-3.5 w-3.5" />
                        <span>HISTORY</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setMomoModalOpen(true)}
                        className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#08090D] px-4 py-2.5 text-[11px] font-bold uppercase text-slate-200 hover:border-[#FF5C00]/50 hover:text-[#FF5C00]"
                      >
                        <Settings className="h-3.5 w-3.5" />
                        <span>MOMO</span>
                      </button>
                    </div>
                  </div>

                  {/* 3 Colored Top-Border Cards */}
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div className="rounded-2xl border border-white/[0.08] border-t-2 border-t-emerald-400 bg-[#08090D] p-6">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        ↗ TOTAL DEPOSITS
                      </p>
                      <p className="mt-3 font-display text-3xl font-extrabold tabular-nums text-white">
                        {formatRwf(data.metrics.totalRevenueRwf).replace(' RWF', '')}{' '}
                        <span className="text-xs font-bold text-emerald-400">RWF</span>
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] border-t-2 border-t-blue-500 bg-[#08090D] p-6">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        WALLET LIABILITIES
                      </p>
                      <p className="mt-3 font-display text-3xl font-extrabold tabular-nums text-white">
                        {formatRwf(data.metrics.walletLiabilitiesRwf).replace(' RWF', '')}{' '}
                        <span className="text-xs font-bold text-blue-400">RWF</span>
                      </p>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] border-t-2 border-t-[#FF5C00] bg-[#08090D] p-6">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        AFFILIATE BALANCES
                      </p>
                      <p className="mt-3 font-display text-3xl font-extrabold tabular-nums text-white">
                        {formatRwf(data.metrics.affiliateBalancesRwf).replace(' RWF', '')}{' '}
                        <span className="text-xs font-bold text-[#FF5C00]">RWF</span>
                      </p>
                    </div>
                  </div>

                  {/* Bottom 2 Columns: RECENT DEPOSITS & TOP WALLET HOLDERS */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <section className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6 lg:col-span-6">
                      <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
                        <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-white">
                          RECENT DEPOSITS
                        </h2>
                        <button
                          type="button"
                          onClick={() => setTab('finance_history')}
                          className="text-[10px] font-bold uppercase tracking-wider text-[#FF5C00] hover:underline"
                        >
                          VIEW ALL →
                        </button>
                      </div>

                      {data.deposits.length === 0 ? (
                        <p className="py-12 text-center text-xs text-slate-500">Nta madepo ahari.</p>
                      ) : (
                        <div className="mt-4 space-y-3">
                          {data.deposits.slice(0, 8).map((dep) => (
                            <div
                              key={dep.$id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-black/50 p-3.5"
                            >
                              <div>
                                <p className="font-mono text-sm font-extrabold text-white">
                                  {formatRwf(dep.amount_rwf)}{' '}
                                  <span className="text-[10px] uppercase text-[#FACC15]">
                                    ({dep.provider === 'mtn_momo' ? 'MTN' : 'AIRTEL'})
                                  </span>
                                </p>
                                <p className="mt-0.5 text-xs text-slate-400">
                                  {dep.sender_name} · {dep.sender_phone}
                                </p>
                              </div>

                              <div className="flex items-center gap-2">
                                {dep.screenshot_file_id && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewScreenshotId(dep.screenshot_file_id!)}
                                    className="rounded-lg border border-white/15 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-200 hover:border-white/30"
                                  >
                                    <Eye className="mr-1 inline h-3 w-3" />
                                    Proof
                                  </button>
                                )}
                                {dep.status === 'pending' ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleReviewDeposit(dep.$id, 'approve')}
                                      className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[10px] font-extrabold uppercase text-black"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleReviewDeposit(dep.$id, 'reject')}
                                      className="rounded-lg bg-red-500/20 px-2.5 py-1 text-[10px] font-bold uppercase text-red-400"
                                    >
                                      Reject
                                    </button>
                                  </>
                                ) : (
                                  <span
                                    className={`text-[10px] font-bold uppercase ${
                                      dep.status === 'approved' ? 'text-emerald-400' : 'text-red-400'
                                    }`}
                                  >
                                    {dep.status}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6 lg:col-span-6">
                      <div className="border-b border-white/[0.06] pb-4">
                        <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-white">
                          TOP WALLET HOLDERS
                        </h2>
                      </div>
                      <div className="mt-4 divide-y divide-white/[0.06]">
                        {data.topWalletHolders.map((u) => (
                          <div key={u.$id} className="flex items-center justify-between py-3 text-xs">
                            <div>
                              <p className="font-bold text-white">{u.name}</p>
                              <p className="text-slate-400">{u.email}</p>
                            </div>
                            <span className="font-mono font-extrabold text-[#FF5C00]">
                              {formatRwf(u.wallet_balance || 0)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* 3. FINANCE HISTORY */}
              {tab === 'finance_history' && data && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">
                    FINANCE HISTORY ({data.deposits.length})
                  </h1>
                  <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#08090D]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/[0.08] text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="px-4 py-3.5">Date</th>
                          <th className="px-4 py-3.5">User / Sender</th>
                          <th className="px-4 py-3.5">Provider</th>
                          <th className="px-4 py-3.5">Amount</th>
                          <th className="px-4 py-3.5">Status</th>
                          <th className="px-4 py-3.5">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {data.deposits.map((dep) => (
                          <tr key={dep.$id}>
                            <td className="px-4 py-3.5 text-slate-400">{formatDateTime(dep.created_at)}</td>
                            <td className="px-4 py-3.5">
                              <p className="font-bold text-white">{dep.sender_name}</p>
                              <p className="text-slate-400">{dep.sender_phone} · {dep.user_email}</p>
                            </td>
                            <td className="px-4 py-3.5 uppercase">{dep.provider.replace('_', ' ')}</td>
                            <td className="px-4 py-3.5 font-mono font-bold text-white">
                              {formatRwf(dep.amount_rwf)}
                            </td>
                            <td className="px-4 py-3.5 uppercase font-bold">
                              <span
                                className={
                                  dep.status === 'approved'
                                    ? 'text-emerald-400'
                                    : dep.status === 'rejected'
                                      ? 'text-red-400'
                                      : 'text-amber-400'
                                }
                              >
                                {dep.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                {dep.screenshot_file_id && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewScreenshotId(dep.screenshot_file_id!)}
                                    className="rounded border border-white/15 px-2 py-1 text-[10px] font-bold"
                                  >
                                    Screenshot
                                  </button>
                                )}
                                {dep.status === 'pending' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleReviewDeposit(dep.$id, 'approve')}
                                      className="rounded bg-emerald-500 px-2 py-1 text-[10px] font-bold text-black"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleReviewDeposit(dep.$id, 'reject')}
                                      className="rounded bg-red-500/20 px-2 py-1 text-[10px] font-bold text-red-400"
                                    >
                                      Reject
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 4. MOVIES & 5. SERIES */}
              {(tab === 'movies' || tab === 'series') && data && (
                <div className="space-y-8">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">
                    {tab === 'movies' ? 'MOVIES MANAGER' : 'SERIES MANAGER'}
                  </h1>

                  <form
                    onSubmit={(e) => handleCreateMediaItem(tab === 'series' ? 'series' : 'movie', e)}
                    className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#08090D] p-6"
                  >
                    <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase text-white">
                      <Plus className="h-4 w-4 text-[#FF5C00]" />
                      <span>{tab === 'series' ? 'Ongeramo Series Nshya' : 'Ongeramo Filime Nshya'}</span>
                    </h2>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Title</label>
                        <input
                          type="text"
                          required
                          value={itemTitle}
                          onChange={(e) => setItemTitle(e.target.value)}
                          placeholder="Izina rya filime cyangwa series"
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Category</label>
                        <select
                          value={itemCategory}
                          onChange={(e) => setItemCategory(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        >
                          {categories.map((c) => (
                            <option key={c.item_id || c.name} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Translator</label>
                        <select
                          value={itemTranslator}
                          onChange={(e) => setItemTranslator(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        >
                          {translators.map((t) => (
                            <option key={t.item_id || t.name} value={t.name}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Country</label>
                        <select
                          value={itemCountry}
                          onChange={(e) => setItemCountry(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        >
                          {countries.map((c) => (
                            <option key={c.item_id || c.name} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Home Section</label>
                        <select
                          value={itemSection}
                          onChange={(e) => setItemSection(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        >
                          {sections.map((s) => (
                            <option key={s.item_id || s.name} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Year</label>
                        <input
                          type="number"
                          value={itemYear}
                          onChange={(e) => setItemYear(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400">Description</label>
                      <textarea
                        rows={2}
                        value={itemDesc}
                        onChange={(e) => setItemDesc(e.target.value)}
                        placeholder="Ibisobanuro bigufi..."
                        className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          Direct Video Upload (Cloud Storage)
                        </label>
                        <input
                          type="file"
                          accept="video/*"
                          onChange={(e) => setItemVideoFile(e.target.files?.[0] || null)}
                          className="mt-1 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-[#FF5C00] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-black"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          OR External Video / Mega Embed URL
                        </label>
                        <input
                          type="url"
                          value={itemVideoUrl}
                          onChange={(e) => setItemVideoUrl(e.target.value)}
                          placeholder="https://..."
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          Poster Image Upload
                        </label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setItemPosterFile(e.target.files?.[0] || null)}
                          className="mt-1 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          OR Poster Image URL
                        </label>
                        <input
                          type="url"
                          value={itemPosterUrl}
                          onChange={(e) => setItemPosterUrl(e.target.value)}
                          placeholder="https://..."
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-white">
                        <input
                          type="checkbox"
                          checked={itemIsVip}
                          onChange={(e) => setItemIsVip(e.target.checked)}
                          className="h-4 w-4 accent-[#FF5C00]"
                        />
                        <span>VIP Only (Abafite VIP Plan bonyine)</span>
                      </label>

                      <button
                        type="submit"
                        disabled={creatingItem}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#FF5C00] px-6 py-2.5 text-xs font-extrabold uppercase text-black hover:bg-[#FF7020] disabled:opacity-60"
                      >
                        {creatingItem ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        <span>
                          {uploadPercent !== null
                            ? `Uploading ${uploadPercent}%...`
                            : creatingItem
                              ? 'Birimo kubikwa...'
                              : 'Bika & Tangaza'}
                        </span>
                      </button>
                    </div>
                  </form>

                  {/* List */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {(tab === 'series' ? data.series : data.movies).map((item) => (
                      <div
                        key={item.$id}
                        className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#08090D] p-4"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-bold text-white">{item.title}</p>
                            {item.is_vip && (
                              <span className="rounded bg-[#FF5C00] px-1.5 py-0.5 text-[9px] font-extrabold text-black">
                                VIP
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">
                            {item.category || '—'} · {item.translator || '—'} · {item.home_section || '—'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleItemVip(item)}
                            className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] font-bold uppercase text-slate-300 hover:border-[#FF5C00]"
                          >
                            {item.is_vip ? 'Make Free' : 'Make VIP'}
                          </button>
                          <Link
                            to={`/watch/${item.$id}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:text-white"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleDeleteMediaItem(item.$id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/20 text-red-400 hover:bg-red-500/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 6. EPISODES */}
              {tab === 'episodes' && data && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">
                    EPISODES MANAGER
                  </h1>

                  <form
                    onSubmit={handleCreateEpisode}
                    className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#08090D] p-6"
                  >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Series</label>
                        <select
                          required
                          value={epSeriesId}
                          onChange={(e) => setEpSeriesId(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        >
                          <option value="">Hitamo Series...</option>
                          {data.series.map((s) => (
                            <option key={s.$id} value={s.$id}>
                              {s.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Season</label>
                        <input
                          type="number"
                          min={1}
                          value={epSeason}
                          onChange={(e) => setEpSeason(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Episode #</label>
                        <input
                          type="number"
                          min={1}
                          value={epNumber}
                          onChange={(e) => setEpNumber(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Episode Title</label>
                        <input
                          type="text"
                          required
                          value={epTitle}
                          onChange={(e) => setEpTitle(e.target.value)}
                          placeholder="Agace ka 1"
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">Video File</label>
                        <input
                          type="file"
                          accept="video/*"
                          onChange={(e) => setEpVideoFile(e.target.files?.[0] || null)}
                          className="mt-1 block w-full text-xs text-slate-300"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">OR Video URL</label>
                        <input
                          type="url"
                          value={epVideoUrl}
                          onChange={(e) => setEpVideoUrl(e.target.value)}
                          placeholder="https://..."
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-white">
                        <input
                          type="checkbox"
                          checked={epIsVip}
                          onChange={(e) => setEpIsVip(e.target.checked)}
                          className="h-4 w-4 accent-[#FF5C00]"
                        />
                        <span>VIP Episode</span>
                      </label>
                      <button
                        type="submit"
                        disabled={creatingEp}
                        className="rounded-xl bg-[#FF5C00] px-5 py-2.5 text-xs font-extrabold uppercase text-black"
                      >
                        {uploadPercent !== null ? `Uploading ${uploadPercent}%...` : 'Add Episode'}
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {data.episodes.map((ep) => (
                      <div
                        key={ep.$id}
                        className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#08090D] px-4 py-3 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-[#FF5C00]">
                            S{ep.season_number}E{ep.episode_number}
                          </span>{' '}
                          <span className="font-bold text-white">{ep.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            apiFetch(`/api/admin/cinema/episodes/${ep.$id}`, { method: 'DELETE' }).then(() =>
                              loadAdminData(true)
                            )
                          }
                          className="text-red-400 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 7. TAXONOMIES: HOME SECTIONS, CATEGORIES, COUNTRIES, TRANSLATORS */}
              {(tab === 'home_sections' ||
                tab === 'categories' ||
                tab === 'countries' ||
                tab === 'translators') &&
                data && (() => {
                  const taxType =
                    tab === 'home_sections'
                      ? 'section'
                      : tab === 'categories'
                        ? 'category'
                        : tab === 'countries'
                          ? 'country'
                          : 'translator';
                  const list = data.taxonomies.filter((t) => t.type === taxType);
                  return (
                    <div className="space-y-6">
                      <h1 className="font-display text-2xl font-extrabold uppercase text-white">{activeLabel}</h1>

                      <form
                        onSubmit={(e) => handleAddTaxonomy(taxType, e)}
                        className="flex flex-wrap gap-3 rounded-2xl border border-white/[0.08] bg-[#08090D] p-5"
                      >
                        <input
                          type="text"
                          required
                          value={newTaxName}
                          onChange={(e) => setNewTaxName(e.target.value)}
                          placeholder={`Ongeramo ${taxType}...`}
                          className="min-w-[220px] flex-1 rounded-xl border border-white/10 bg-[#121622] px-4 py-2.5 text-xs text-white focus:border-[#FF5C00] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-xl bg-[#FF5C00] px-5 py-2.5 text-xs font-extrabold uppercase text-black"
                        >
                          + Add
                        </button>
                      </form>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {list.map((it) => (
                          <div
                            key={it.$id || it.item_id}
                            className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#08090D] px-4 py-3 text-xs"
                          >
                            <span className="font-bold text-white">{it.name}</span>
                            {it.$id && (
                              <button
                                type="button"
                                onClick={() => handleDeleteTaxonomy(it.$id)}
                                className="text-red-400 hover:text-red-300"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

              {/* 8. MEGA STORAGE */}
              {tab === 'mega_storage' && data && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">
                    MEGA &amp; CLOUD STORAGE
                  </h1>
                  <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#08090D]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/[0.08] text-[10px] font-bold uppercase text-slate-400">
                        <tr>
                          <th className="px-4 py-3.5">Title</th>
                          <th className="px-4 py-3.5">Source</th>
                          <th className="px-4 py-3.5">Size</th>
                          <th className="px-4 py-3.5">Views</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {[...data.movies, ...data.series].map((v) => (
                          <tr key={v.$id}>
                            <td className="px-4 py-3 font-bold text-white">{v.title}</td>
                            <td className="px-4 py-3 font-mono text-slate-400">
                              {v.video_url ? v.video_url : `Storage:${v.file_id}`}
                            </td>
                            <td className="px-4 py-3 font-mono">{formatBytes(v.file_size)}</td>
                            <td className="px-4 py-3 font-mono">{v.views_count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 9. AFFILIATE MANAGER */}
              {tab === 'affiliate_manager' && data && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">
                    AFFILIATE MANAGER
                  </h1>
                  <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-6">
                    <h2 className="text-xs font-extrabold uppercase text-white">Payout Requests</h2>
                    {data.payouts.length === 0 ? (
                      <p className="mt-4 text-xs text-slate-500">Nta busabe bwo kubikuza buhari.</p>
                    ) : (
                      <div className="mt-4 space-y-3">
                        {data.payouts.map((p) => (
                          <div
                            key={p.$id}
                            className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-black/50 p-4 text-xs"
                          >
                            <div>
                              <p className="font-bold text-white">
                                {formatRwf(p.amount_rwf)} · {p.phone}
                              </p>
                              <p className="text-slate-400">{p.user_email}</p>
                            </div>
                            {p.status === 'pending' ? (
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    apiFetch(`/api/admin/cinema/payouts/${p.$id}/review`, {
                                      method: 'POST',
                                      body: JSON.stringify({ status: 'paid' }),
                                    }).then(() => loadAdminData(true))
                                  }
                                  className="rounded bg-emerald-500 px-3 py-1 font-bold text-black"
                                >
                                  Mark Paid
                                </button>
                              </div>
                            ) : (
                              <span className="font-bold uppercase text-emerald-400">{p.status}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 10. SUPPORT MESSAGES */}
              {tab === 'support_messages' && data && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">
                    SUPPORT MESSAGES ({data.supportMessages.length})
                  </h1>
                  <div className="space-y-3">
                    {data.supportMessages.length === 0 ? (
                      <div className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-10 text-center text-xs text-slate-500">
                        Nta butumwa bw’ubufasha buraboneka.
                      </div>
                    ) : (
                      data.supportMessages.map((m) => (
                        <div
                          key={m.$id}
                          className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-white">{m.subject}</span> ·{' '}
                              <span className="text-slate-400">
                                {m.name} ({m.email})
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                apiFetch(`/api/admin/cinema/support/${m.$id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ status: m.status === 'open' ? 'resolved' : 'open' }),
                                }).then(() => loadAdminData(true))
                              }
                              className={`rounded-lg px-3 py-1 font-bold uppercase ${
                                m.status === 'resolved'
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-[#FF5C00] text-black'
                              }`}
                            >
                              {m.status === 'resolved' ? 'Resolved' : 'Mark Resolved'}
                            </button>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-slate-300">{m.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* 11. USERS */}
              {tab === 'users' && data && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">
                    USERS ({data.users.length})
                  </h1>
                  <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#08090D]">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/[0.08] text-[10px] font-bold uppercase text-slate-400">
                        <tr>
                          <th className="px-4 py-3.5">User</th>
                          <th className="px-4 py-3.5">Role</th>
                          <th className="px-4 py-3.5">Wallet</th>
                          <th className="px-4 py-3.5">VIP</th>
                          <th className="px-4 py-3.5">Manage</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {data.users.map((u) => {
                          const vip = isVipActive(u.vip_expires_at);
                          const editing = editingUserId === u.$id;
                          return (
                            <tr key={u.$id}>
                              <td className="px-4 py-3.5">
                                <p className="font-bold text-white">{u.name}</p>
                                <p className="text-slate-400">{u.email}</p>
                              </td>
                              <td className="px-4 py-3.5 uppercase font-bold text-[#FF5C00]">{u.role}</td>
                              <td className="px-4 py-3.5 font-mono font-bold text-white">
                                {formatRwf(u.wallet_balance || 0)}
                              </td>
                              <td className="px-4 py-3.5">
                                {vip ? (
                                  <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                                    <Crown className="h-3.5 w-3.5" /> Active
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Free</span>
                                )}
                              </td>
                              <td className="px-4 py-3.5">
                                {editing ? (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="number"
                                      value={editWalletVal}
                                      onChange={(e) => setEditWalletVal(e.target.value)}
                                      placeholder="RWF"
                                      className="w-24 rounded border border-white/15 bg-black px-2 py-1 text-xs"
                                    />
                                    <input
                                      type="number"
                                      value={editVipDays}
                                      onChange={(e) => setEditVipDays(e.target.value)}
                                      placeholder="VIP days"
                                      className="w-20 rounded border border-white/15 bg-black px-2 py-1 text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveUserWalletAndVip(u.$id)}
                                      className="rounded bg-[#FF5C00] px-2.5 py-1 font-bold text-black"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingUserId('')}
                                      className="text-slate-400"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingUserId(u.$id);
                                      setEditWalletVal(String(u.wallet_balance || 0));
                                      setEditVipDays('30');
                                    }}
                                    className="rounded-lg border border-white/15 px-3 py-1 font-bold uppercase hover:border-[#FF5C00]"
                                  >
                                    Edit Balance / VIP
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 12. VIP PLANS */}
              {tab === 'vip_plans' && data && (
                <div className="space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">VIP PLANS</h1>
                  <form
                    onSubmit={handleCreateVipPlan}
                    className="grid grid-cols-1 gap-3 rounded-2xl border border-white/[0.08] bg-[#08090D] p-5 sm:grid-cols-5"
                  >
                    <input
                      type="text"
                      required
                      value={newPlanName}
                      onChange={(e) => setNewPlanName(e.target.value)}
                      placeholder="Plan Name"
                      className="rounded-xl border border-white/10 bg-[#121622] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={newPlanTagline}
                      onChange={(e) => setNewPlanTagline(e.target.value)}
                      placeholder="Tagline"
                      className="rounded-xl border border-white/10 bg-[#121622] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      value={newPlanDays}
                      onChange={(e) => setNewPlanDays(e.target.value)}
                      placeholder="Days"
                      className="rounded-xl border border-white/10 bg-[#121622] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      min={100}
                      value={newPlanPrice}
                      onChange={(e) => setNewPlanPrice(e.target.value)}
                      placeholder="Price RWF"
                      className="rounded-xl border border-white/10 bg-[#121622] px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-[#FF5C00] px-4 py-2 text-xs font-extrabold uppercase text-black"
                    >
                      + Add Plan
                    </button>
                  </form>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {data.vipPlans.map((pl) => (
                      <div
                        key={pl.plan_id}
                        className="rounded-2xl border border-white/[0.08] bg-[#08090D] p-5"
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="font-bold text-white">{pl.name}</h3>
                          <button
                            type="button"
                            onClick={() =>
                              apiFetch(`/api/admin/cinema/vip-plans/${pl.plan_id}`, {
                                method: 'DELETE',
                              }).then(() => loadAdminData(true))
                            }
                            className="text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">{pl.tagline}</p>
                        <p className="mt-3 font-mono text-xl font-extrabold text-[#FF5C00]">
                          {formatRwf(pl.price_rwf)}
                        </p>
                        <p className="text-[11px] text-slate-400">Iminsi {pl.duration_days}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 13. FOOTER SETTINGS */}
              {tab === 'footer_settings' && (
                <div className="max-w-2xl space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">
                    FOOTER SETTINGS
                  </h1>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveSettingsGroup(footerForm);
                    }}
                    className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#08090D] p-6"
                  >
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400">
                        FOOTER QUOTE
                      </label>
                      <textarea
                        rows={3}
                        value={footerForm.footer_quote}
                        onChange={(e) => setFooterForm({ ...footerForm, footer_quote: e.target.value })}
                        className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          CONTACT PHONE
                        </label>
                        <input
                          type="text"
                          value={footerForm.momo_support_phone}
                          onChange={(e) => setFooterForm({ ...footerForm, momo_support_phone: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          SUPPORT EMAIL
                        </label>
                        <input
                          type="email"
                          value={footerForm.support_email}
                          onChange={(e) => setFooterForm({ ...footerForm, support_email: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          WHATSAPP URL
                        </label>
                        <input
                          type="url"
                          value={footerForm.footer_whatsapp}
                          onChange={(e) => setFooterForm({ ...footerForm, footer_whatsapp: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          YOUTUBE URL
                        </label>
                        <input
                          type="url"
                          value={footerForm.footer_youtube}
                          onChange={(e) => setFooterForm({ ...footerForm, footer_youtube: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          INSTAGRAM URL
                        </label>
                        <input
                          type="url"
                          value={footerForm.footer_instagram}
                          onChange={(e) => setFooterForm({ ...footerForm, footer_instagram: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400">
                          TIKTOK URL
                        </label>
                        <input
                          type="url"
                          value={footerForm.footer_tiktok}
                          onChange={(e) => setFooterForm({ ...footerForm, footer_tiktok: e.target.value })}
                          className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="rounded-xl bg-[#FF5C00] px-6 py-2.5 text-xs font-extrabold uppercase text-black"
                    >
                      SAVE FOOTER SETTINGS
                    </button>
                  </form>
                </div>
              )}

              {/* 14. SETTINGS */}
              {tab === 'settings' && (
                <div className="max-w-xl space-y-6">
                  <h1 className="font-display text-2xl font-extrabold uppercase text-white">SETTINGS</h1>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveSettingsGroup(generalForm);
                    }}
                    className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#08090D] p-6"
                  >
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400">SITE NAME</label>
                      <input
                        type="text"
                        value={generalForm.site_name}
                        onChange={(e) => setGeneralForm({ ...generalForm, site_name: e.target.value })}
                        className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-3.5 py-2.5 text-xs text-white"
                      />
                    </div>
                    <label className="flex items-center gap-3 text-xs font-bold text-white">
                      <input
                        type="checkbox"
                        checked={generalForm.allow_registrations}
                        onChange={(e) =>
                          setGeneralForm({ ...generalForm, allow_registrations: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#FF5C00]"
                      />
                      <span>Allow New Registrations</span>
                    </label>
                    <label className="flex items-center gap-3 text-xs font-bold text-white">
                      <input
                        type="checkbox"
                        checked={generalForm.maintenance_mode}
                        onChange={(e) =>
                          setGeneralForm({ ...generalForm, maintenance_mode: e.target.checked })
                        }
                        className="h-4 w-4 accent-[#FF5C00]"
                      />
                      <span>Maintenance Mode</span>
                    </label>
                    <button
                      type="submit"
                      className="rounded-xl bg-[#FF5C00] px-6 py-2.5 text-xs font-extrabold uppercase text-black"
                    >
                      SAVE SETTINGS
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* MOMO PAYMENT MODAL (exact match to Screenshot 6) */}
      {momoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#08090D] p-7 shadow-2xl">
            <button
              type="button"
              onClick={() => setMomoModalOpen(false)}
              aria-label="Funga"
              className="absolute right-4 top-4 text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#FF5C00]/30 bg-[#FF5C00]/15 text-[#FF5C00]">
                <CreditCard className="h-6 w-6" />
              </div>
              <h2 className="mt-4 font-display text-xl font-extrabold uppercase tracking-tight text-white">
                MOMO PAYMENT
              </h2>
            </div>

            <form onSubmit={handleSaveMomoSettings} className="mt-6 space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  BUSINESS NAME
                </label>
                <input
                  type="text"
                  required
                  value={momoBusinessName}
                  onChange={(e) => setMomoBusinessName(e.target.value)}
                  placeholder="RWACINEMA"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-4 py-3 text-sm text-white focus:border-[#FF5C00] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  MERCHANT CODE
                </label>
                <input
                  type="text"
                  value={momoMerchantCode}
                  onChange={(e) => setMomoMerchantCode(e.target.value)}
                  placeholder="123456"
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-4 py-3 font-mono text-sm text-white focus:border-[#FF5C00] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  SUPPORT PHONE
                </label>
                <input
                  type="text"
                  value={momoSupportPhone}
                  onChange={(e) => setMomoSupportPhone(e.target.value)}
                  placeholder="+2507..."
                  className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#121622] px-4 py-3 text-sm text-white focus:border-[#FF5C00] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingMomo}
                className="mt-2 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#FF5C00] text-xs font-extrabold uppercase tracking-wider text-black hover:bg-[#FF7020] disabled:opacity-60"
              >
                {savingMomo ? 'SAVING...' : 'SAVE SETTINGS'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Screenshot Proof Lightbox */}
      {previewScreenshotId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setPreviewScreenshotId('')}
        >
          <div className="relative max-w-lg rounded-2xl border border-white/15 bg-[#08090D] p-3">
            <img
              src={`/api/thumbnails/${previewScreenshotId}`}
              alt="MoMo Payment Proof"
              referrerPolicy="no-referrer"
              className="max-h-[80vh] rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
