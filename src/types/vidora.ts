export interface RuntimeConfig {
  configured: boolean;
  schemaReady: boolean;
  endpoint: string;
  projectId: string;
  databaseId: string;
  videosBucketId: string;
  thumbnailsBucketId: string;
  maxFileSizeBytes?: number;
  supportEmail: string;
  providers: {
    stripe: boolean;
    flutterwave: boolean;
    mobile_money: boolean;
  };
}

export interface UserProfile {
  $id: string;
  user_id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  plan_id: string;
  plan_name: string;
  storage_limit: number;
  storage_used: number;
  wallet_balance?: number;
  receiver_code?: string;
  vip_expires_at?: string;
  vip_plan_name?: string;
  affiliate_code?: string;
  referred_by?: string;
  affiliate_balance?: number;
  avatar_url?: string;
  created_at: string;
}

export type VideoVisibility = 'public' | 'unlisted' | 'private';

export interface VideoDoc {
  $id: string;
  video_id: string;
  user_id: string;
  owner_name: string;
  title: string;
  description: string;
  file_id: string;
  video_url?: string;
  poster_url?: string;
  content_type?: 'movie' | 'series';
  category?: string;
  country?: string;
  translator?: string;
  release_year?: number;
  is_vip?: boolean;
  home_section?: string;
  quality_variants: string;
  thumbnail_id: string;
  folder_id: string;
  mime_type: string;
  file_size: number;
  duration: number;
  visibility: VideoVisibility;
  sharing_disabled: boolean;
  share_token: string;
  views_count: number;
  status: 'ready' | 'removed';
  created_at: string;
  updated_at: string;
}

export interface EpisodeDoc {
  $id: string;
  episode_id: string;
  series_id: string;
  season_number: number;
  episode_number: number;
  title: string;
  description?: string;
  file_id?: string;
  video_url?: string;
  duration?: number;
  is_vip?: boolean;
  created_at: string;
}

export interface CatalogItemDoc {
  $id: string;
  item_id: string;
  type: 'category' | 'country' | 'translator' | 'section';
  name: string;
  slug: string;
  sort_order: number;
  created_at: string;
}

export interface VipPlanDoc {
  $id?: string;
  plan_id: string;
  name: string;
  tagline: string;
  duration_days: number;
  price_rwf: number;
  features: string;
  is_active: boolean;
  sort_order: number;
}

export interface MomoDepositDoc {
  $id: string;
  deposit_id: string;
  user_id: string;
  user_email?: string;
  sender_name: string;
  sender_phone: string;
  provider: 'mtn_momo' | 'airtel_money';
  amount_rwf: number;
  screenshot_file_id?: string;
  status: 'pending' | 'approved' | 'rejected';
  admin_note?: string;
  created_at: string;
  reviewed_at?: string;
}

export interface SupportMessageDoc {
  $id: string;
  message_id: string;
  user_id?: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'open' | 'resolved';
  created_at: string;
}

export interface PayoutRequestDoc {
  $id: string;
  payout_id: string;
  user_id: string;
  user_email?: string;
  phone: string;
  amount_rwf: number;
  status: 'pending' | 'paid' | 'rejected';
  created_at: string;
}

export interface FolderDoc {
  $id: string;
  folder_id: string;
  user_id: string;
  name: string;
  created_at: string;
}

export interface StoragePlan {
  $id?: string;
  plan_id: string;
  name: string;
  tagline: string;
  storage_bytes: number;
  price_monthly: number;
  price_yearly: number;
  currency: string;
  features: string;
  is_active: boolean;
  sort_order: number;
}

export interface SubscriptionDoc {
  $id: string;
  subscription_id: string;
  user_id: string;
  plan_id: string;
  plan_name: string;
  storage_bytes: number;
  billing_cycle: 'monthly' | 'yearly';
  status: 'active' | 'expired' | 'cancelled';
  provider: string;
  started_at: string;
  expires_at: string;
}

export interface PaymentDoc {
  $id: string;
  payment_id: string;
  user_id: string;
  user_email?: string;
  plan_id: string;
  plan_name: string;
  billing_cycle: 'monthly' | 'yearly';
  provider: 'stripe' | 'flutterwave' | 'mobile_money' | 'wallet';
  provider_ref?: string;
  amount: number;
  currency: string;
  status: 'pending' | 'completed' | 'failed';
  failure_reason?: string;
  created_at: string;
  verified_at?: string;
}

export interface NotificationDoc {
  $id: string;
  notification_id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

export interface AdminLogDoc {
  $id: string;
  log_id: string;
  actor_id: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  created_at: string;
}

export interface PlatformSettings {
  $id?: string;
  site_name: string;
  max_upload_bytes: number;
  default_free_bytes: number;
  allow_registrations: boolean;
  maintenance_mode: boolean;
  support_email: string;
  momo_business_name?: string;
  momo_merchant_code?: string;
  momo_support_phone?: string;
  finance_mode?: boolean;
  footer_quote?: string;
  footer_whatsapp?: string;
  footer_youtube?: string;
  footer_instagram?: string;
  footer_tiktok?: string;
}

export interface PublicSiteSettings {
  site_name: string;
  support_email: string;
  momo_business_name: string;
  momo_merchant_code: string;
  momo_support_phone: string;
  footer_quote: string;
  footer_whatsapp: string;
  footer_youtube: string;
  footer_instagram: string;
  footer_tiktok: string;
}
