import 'dotenv/config';
import crypto from 'node:crypto';

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

export interface ServerConfig {
  appUrl: string;
  appwriteEndpoint: string;
  appwriteProjectId: string;
  appwriteApiKey: string;
  databaseId: string;
  videosBucketId: string;
  thumbnailsBucketId: string;
  initialAdminEmail: string;
  signingSecret: string;
  stripeSecretKey: string;
  stripeWebhookSecret: string;
  flutterwaveSecretKey: string;
  flutterwaveSecretHash: string;
  momoBaseUrl: string;
  momoApiUser: string;
  momoApiKey: string;
  momoSubscriptionKey: string;
  momoTargetEnv: string;
  supportEmail: string;
}

export function getServerConfig(): ServerConfig {
  const endpoint =
    process.env.APPWRITE_ENDPOINT ||
    process.env.VITE_APPWRITE_ENDPOINT ||
    'https://fra.cloud.appwrite.io/v1';

  const projectId =
    process.env.APPWRITE_PROJECT_ID ||
    process.env.VITE_APPWRITE_PROJECT_ID ||
    '6b1a94c6001e3523bcfd';

  return {
    appUrl: (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
    appwriteEndpoint: endpoint.replace(/\/$/, ''),
    appwriteProjectId: projectId.trim(),
    appwriteApiKey: (process.env.APPWRITE_API_KEY || '').trim(),
    databaseId: (
      process.env.APPWRITE_DATABASE_ID ||
      process.env.VITE_APPWRITE_DATABASE_ID ||
      'vidora_db'
    ).trim(),
    videosBucketId: (
      process.env.APPWRITE_VIDEOS_BUCKET_ID ||
      process.env.VITE_APPWRITE_VIDEOS_BUCKET_ID ||
      'vidora_videos'
    ).trim(),
    thumbnailsBucketId: (
      process.env.APPWRITE_THUMBNAILS_BUCKET_ID ||
      process.env.VITE_APPWRITE_THUMBNAILS_BUCKET_ID ||
      'vidora_thumbnails'
    ).trim(),
    initialAdminEmail: (process.env.INITIAL_ADMIN_EMAIL || '').trim().toLowerCase(),
    signingSecret: process.env.VIDORA_JWT_SECRET || EPHEMERAL_SIGNING_SECRET,
    stripeSecretKey: (process.env.STRIPE_SECRET_KEY || '').trim(),
    stripeWebhookSecret: (process.env.STRIPE_WEBHOOK_SECRET || '').trim(),
    flutterwaveSecretKey: (process.env.FLUTTERWAVE_SECRET_KEY || '').trim(),
    flutterwaveSecretHash: (process.env.FLUTTERWAVE_SECRET_HASH || '').trim(),
    momoBaseUrl: (process.env.MOMO_BASE_URL || 'https://sandbox.momodeveloper.mtn.com').replace(/\/$/, ''),
    momoApiUser: (process.env.MOMO_API_USER || '').trim(),
    momoApiKey: (process.env.MOMO_API_KEY || '').trim(),
    momoSubscriptionKey: (process.env.MOMO_SUBSCRIPTION_KEY || '').trim(),
    momoTargetEnv: (process.env.MOMO_TARGET_ENVIRONMENT || 'sandbox').trim(),
    supportEmail: (process.env.SUPPORT_EMAIL || 'support@rwacinema.example.com').trim(),
  };
}

export function isAppwriteConfigured(): boolean {
  const cfg = getServerConfig();
  return Boolean(cfg.appwriteEndpoint && cfg.appwriteProjectId && cfg.appwriteApiKey);
}

export const COLLECTIONS = {
  USERS: 'users',
  VIDEOS: 'videos',
  STORAGE_PLANS: 'storage_plans',
  SUBSCRIPTIONS: 'subscriptions',
  PAYMENTS: 'payments',
  VIDEO_VIEWS: 'video_views',
  FOLDERS: 'folders',
  NOTIFICATIONS: 'notifications',
  ADMIN_LOGS: 'admin_logs',
  PLATFORM_SETTINGS: 'platform_settings',
  EPISODES: 'episodes',
  CATALOG_ITEMS: 'catalog_items',
  WATCHLIST: 'watchlist',
  MOMO_DEPOSITS: 'momo_deposits',
  VIP_PLANS: 'vip_plans',
  SUPPORT_MESSAGES: 'support_messages',
  PAYOUT_REQUESTS: 'payout_requests',
} as const;

export const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/x-msvideo',
  'video/ogg',
]);

export const DEFAULT_STORAGE_PLANS = [
  {
    plan_id: 'plan_free',
    name: 'Free',
    tagline: 'For personal clips and quick browser previews',
    storage_bytes: 2 * 1024 * 1024 * 1024,
    price_monthly: 0,
    price_yearly: 0,
    currency: 'USD',
    features: JSON.stringify([
      '2 GB encrypted cloud storage',
      'Instant shareable browser watch links',
      'Public, unlisted, and private video controls',
      'HTTP Range seekable HTML5 playback',
    ]),
    is_active: true,
    sort_order: 1,
  },
  {
    plan_id: 'plan_starter',
    name: 'Starter',
    tagline: 'For independent creators and educators',
    storage_bytes: 20 * 1024 * 1024 * 1024,
    price_monthly: 9,
    price_yearly: 90,
    currency: 'USD',
    features: JSON.stringify([
      '20 GB cloud video storage',
      'Chunked resumable uploads up to 2 GB/file',
      'Custom thumbnails and folder organization',
      'View analytics and share link revocation',
    ]),
    is_active: true,
    sort_order: 2,
  },
  {
    plan_id: 'plan_pro',
    name: 'Pro',
    tagline: 'For studios, agencies, and daily publishers',
    storage_bytes: 100 * 1024 * 1024 * 1024,
    price_monthly: 29,
    price_yearly: 290,
    currency: 'USD',
    features: JSON.stringify([
      '100 GB cloud video storage',
      'Chunked resumable uploads up to 5 GB/file',
      'Multi-quality variant playback support',
      'Priority streaming delivery and view logs',
    ]),
    is_active: true,
    sort_order: 3,
  },
  {
    plan_id: 'plan_business',
    name: 'Business',
    tagline: 'For growing media teams and client portals',
    storage_bytes: 500 * 1024 * 1024 * 1024,
    price_monthly: 79,
    price_yearly: 790,
    currency: 'USD',
    features: JSON.stringify([
      '500 GB cloud video storage',
      'Unlimited folders and private client vaults',
      'Verified billing history and GST/VAT receipts',
      'Dedicated team support channel',
    ]),
    is_active: true,
    sort_order: 4,
  },
  {
    plan_id: 'plan_enterprise',
    name: 'Enterprise',
    tagline: 'For high-volume archives and production houses',
    storage_bytes: 1024 * 1024 * 1024 * 1024,
    price_monthly: 149,
    price_yearly: 1490,
    currency: 'USD',
    features: JSON.stringify([
      '1 TB cloud video storage',
      'Signed token-gated private screening rooms',
      'Audit logs and custom platform policies',
      'SLA-backed onboarding and migration help',
    ]),
    is_active: true,
    sort_order: 5,
  },
];

export const DEFAULT_VIP_PLANS = [
  {
    plan_id: 'vip_daily',
    name: 'Umunsi 1 (Daily)',
    tagline: 'Reba filime na series zose za VIP amasaha 24',
    duration_days: 1,
    price_rwf: 500,
    features: JSON.stringify([
      'Filime na Series zose za VIP',
      'Amashusho meza (HD Streaming)',
      'Nta matangazo (No Ads)',
    ]),
    is_active: true,
    sort_order: 1,
  },
  {
    plan_id: 'vip_weekly',
    name: 'Icyumweru 1 (Weekly)',
    tagline: 'Iminsi 7 yo kureba filime zisobanuwe nta mupaka',
    duration_days: 7,
    price_rwf: 2000,
    features: JSON.stringify([
      'Filime na Series zose za VIP',
      'Episodes zose nshya mbere y’abandi',
      'Amashusho meza (Full HD)',
    ]),
    is_active: true,
    sort_order: 2,
  },
  {
    plan_id: 'vip_monthly',
    name: 'Ukwezi 1 (Monthly)',
    tagline: 'Hitamo cyane: Iminsi 30 yo kureba filime nta nkomyi',
    duration_days: 30,
    price_rwf: 5000,
    features: JSON.stringify([
      'Filime na Series zose za VIP',
      'Episodes nshya zisohoka buri munsi',
      'Urutonde Rwanjye & HD Streaming',
      'Ubufasha bwihuse kuri WhatsApp',
    ]),
    is_active: true,
    sort_order: 3,
  },
  {
    plan_id: 'vip_quarterly',
    name: 'Amezi 3 (VIP Pro)',
    tagline: 'Iminsi 90 y’imyidagaduro ku giciro cyiza',
    duration_days: 90,
    price_rwf: 12000,
    features: JSON.stringify([
      'Byose biri muri Monthly VIP',
      'Uzigama 3,000 RWF ku mezi 3',
      'Kureba kuri telefone na mudasobwa',
    ]),
    is_active: true,
    sort_order: 4,
  },
];

export const DEFAULT_CATALOG_TAXONOMIES = [
  { item_id: 'cat_action', type: 'category', name: 'Action', slug: 'action', sort_order: 1 },
  { item_id: 'cat_drama', type: 'category', name: 'Drama', slug: 'drama', sort_order: 2 },
  { item_id: 'cat_comedy', type: 'category', name: 'Comedy', slug: 'comedy', sort_order: 3 },
  { item_id: 'cat_romance', type: 'category', name: 'Romance', slug: 'romance', sort_order: 4 },
  { item_id: 'cat_scifi', type: 'category', name: 'Sci-Fi', slug: 'sci-fi', sort_order: 5 },
  { item_id: 'cat_horror', type: 'category', name: 'Horror', slug: 'horror', sort_order: 6 },
  { item_id: 'cnt_usa', type: 'country', name: 'USA', slug: 'usa', sort_order: 1 },
  { item_id: 'cnt_rwanda', type: 'country', name: 'Rwanda', slug: 'rwanda', sort_order: 2 },
  { item_id: 'cnt_korea', type: 'country', name: 'Korea', slug: 'korea', sort_order: 3 },
  { item_id: 'cnt_india', type: 'country', name: 'India', slug: 'india', sort_order: 4 },
  { item_id: 'cnt_nigeria', type: 'country', name: 'Nigeria', slug: 'nigeria', sort_order: 5 },
  { item_id: 'tr_rocky', type: 'translator', name: 'Rocky Kimomo', slug: 'rocky-kimomo', sort_order: 1 },
  { item_id: 'tr_sankara', type: 'translator', name: 'Sankara', slug: 'sankara', sort_order: 2 },
  { item_id: 'tr_junior', type: 'translator', name: 'Junior Giti', slug: 'junior-giti', sort_order: 3 },
  { item_id: 'tr_pk', type: 'translator', name: 'PK', slug: 'pk', sort_order: 4 },
  { item_id: 'tr_b24', type: 'translator', name: 'B-24', slug: 'b-24', sort_order: 5 },
  { item_id: 'sec_trending', type: 'section', name: 'Filime Zigezweho', slug: 'filime-zigezweho', sort_order: 1 },
  { item_id: 'sec_series', type: 'section', name: 'Series Zisobanuwe', slug: 'series-zisobanuwe', sort_order: 2 },
  { item_id: 'sec_new', type: 'section', name: 'Filime Nshya', slug: 'filime-nshya', sort_order: 3 },
];
