import {
  Client,
  Compression,
  Permission,
  Role,
  Storage,
  TablesDB,
  TablesDBIndexType,
} from 'node-appwrite';
import {
  COLLECTIONS,
  DEFAULT_CATALOG_TAXONOMIES,
  DEFAULT_STORAGE_PLANS,
  DEFAULT_VIP_PLANS,
  getServerConfig,
} from './config.ts';

export interface ProvisionReport {
  databaseId: string;
  collectionsCreated: string[];
  bucketsCreated: string[];
  plansSeeded: number;
  warnings: string[];
}

function isAlreadyExistsError(err: unknown): boolean {
  const e = err as { code?: number; type?: string; message?: string };
  return (
    e?.code === 409 ||
    e?.type === 'document_already_exists' ||
    e?.type === 'row_already_exists' ||
    e?.type === 'database_already_exists' ||
    e?.type === 'collection_already_exists' ||
    e?.type === 'table_already_exists' ||
    e?.type === 'attribute_already_exists' ||
    e?.type === 'column_already_exists' ||
    e?.type === 'index_already_exists' ||
    e?.type === 'storage_bucket_already_exists'
  );
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function ensureTable(
  tablesDB: TablesDB,
  databaseId: string,
  tableId: string,
  name: string,
  permissions: string[],
  createdList: string[]
): Promise<void> {
  try {
    await tablesDB.getTable({ databaseId, tableId });
  } catch {
    try {
      await tablesDB.createTable({
        databaseId,
        tableId,
        name,
        permissions,
        rowSecurity: true,
        enabled: true,
      });
      createdList.push(tableId);
    } catch (err) {
      if (!isAlreadyExistsError(err)) throw err;
    }
  }
}

async function safeColumn(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    if (!isAlreadyExistsError(err)) throw err;
  }
}

async function waitForColumnsAvailable(
  tablesDB: TablesDB,
  databaseId: string,
  tableId: string
): Promise<void> {
  for (let i = 0; i < 25; i++) {
    const res = await tablesDB.listColumns({ databaseId, tableId });
    const pending = (res.columns as Array<{ status?: string }>).some(
      (c) => c.status && c.status !== 'available'
    );
    if (!pending) return;
    await sleep(350);
  }
}

async function safeIndex(
  tablesDB: TablesDB,
  databaseId: string,
  tableId: string,
  key: string,
  type: TablesDBIndexType,
  columns: string[]
): Promise<void> {
  try {
    await tablesDB.createIndex({
      databaseId,
      tableId,
      key,
      type,
      columns,
    });
  } catch (err) {
    if (!isAlreadyExistsError(err)) throw err;
  }
}

export async function provisionAppwriteSchema(override?: {
  endpoint?: string;
  projectId?: string;
  apiKey?: string;
  databaseId?: string;
  videosBucketId?: string;
  thumbnailsBucketId?: string;
}): Promise<ProvisionReport> {
  const cfg = getServerConfig();
  const endpoint = (override?.endpoint || cfg.appwriteEndpoint).replace(/\/$/, '');
  const projectId = (override?.projectId || cfg.appwriteProjectId).trim();
  const apiKey = (override?.apiKey || cfg.appwriteApiKey).trim();
  const databaseId = (override?.databaseId || cfg.databaseId).trim();
  const videosBucketId = (override?.videosBucketId || cfg.videosBucketId).trim();
  const thumbnailsBucketId = (override?.thumbnailsBucketId || cfg.thumbnailsBucketId).trim();

  if (!endpoint || !projectId || !apiKey) {
    throw new Error('Endpoint, project ID, and API key are required for provisioning.');
  }

  const client = new Client().setEndpoint(endpoint).setProject(projectId).setKey(apiKey);
  const tablesDB = new TablesDB(client);
  const storage = new Storage(client);

  const report: ProvisionReport = {
    databaseId,
    collectionsCreated: [],
    bucketsCreated: [],
    plansSeeded: 0,
    warnings: [],
  };

  // 1. Ensure Database
  try {
    await tablesDB.get({ databaseId });
  } catch {
    try {
      await tablesDB.create({ databaseId, name: 'RwaCinema Production DB', enabled: true });
    } catch (err) {
      if (!isAlreadyExistsError(err)) throw err;
    }
  }

  // 2. Core + Cinema Tables & Columns
  // users
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.USERS,
    'Users',
    [Permission.read(Role.users())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'email', size: 255, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'name', size: 128, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'role', size: 32, required: false, xdefault: 'user' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'status', size: 32, required: false, xdefault: 'active' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'plan_id', size: 64, required: false, xdefault: 'plan_free' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'plan_name', size: 64, required: false, xdefault: 'Free' })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'storage_limit', required: false, xdefault: 2147483648 })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'storage_used', required: false, xdefault: 0 })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'wallet_balance', required: false, xdefault: 0 })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'receiver_code', size: 16, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'vip_expires_at', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'vip_plan_name', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'affiliate_code', size: 32, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'referred_by', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'affiliate_balance', required: false, xdefault: 0 })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'avatar_url', size: 512, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.USERS, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.USERS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.USERS, 'idx_user_id', TablesDBIndexType.Unique, ['user_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.USERS, 'idx_email', TablesDBIndexType.Key, ['email']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.USERS, 'idx_status', TablesDBIndexType.Key, ['status']);

  // videos (Movies & Series + Creator uploads)
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.VIDEOS,
    'Videos',
    [Permission.read(Role.users())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'video_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'owner_name', size: 128, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'title', size: 200, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'description', size: 5000, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'file_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'video_url', size: 1000, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'poster_url', size: 1000, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'content_type', size: 32, required: false, xdefault: 'movie' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'category', size: 128, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'country', size: 128, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'translator', size: 128, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'release_year', required: false, xdefault: 2026 })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'is_vip', required: false, xdefault: false })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'home_section', size: 128, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'quality_variants', size: 2000, required: false, xdefault: '[]' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'thumbnail_id', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'folder_id', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'mime_type', size: 128, required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'file_size', required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'duration', required: false, xdefault: 0 })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'visibility', size: 32, required: false, xdefault: 'public' })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'sharing_disabled', required: false, xdefault: false })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'share_token', size: 128, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'views_count', required: false, xdefault: 0 })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'status', size: 32, required: false, xdefault: 'ready' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'created_at', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEOS, key: 'updated_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.VIDEOS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.VIDEOS, 'idx_video_id', TablesDBIndexType.Unique, ['video_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.VIDEOS, 'idx_vid_user_id', TablesDBIndexType.Key, ['user_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.VIDEOS, 'idx_vid_folder_id', TablesDBIndexType.Key, ['folder_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.VIDEOS, 'idx_vid_visibility', TablesDBIndexType.Key, ['visibility']);

  // episodes
  await ensureTable(tablesDB, databaseId, COLLECTIONS.EPISODES, 'Episodes', [], report.collectionsCreated);
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'episode_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'series_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'season_number', required: false, xdefault: 1 })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'episode_number', required: false, xdefault: 1 })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'title', size: 200, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'description', size: 2000, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'file_id', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'video_url', size: 1000, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'duration', required: false, xdefault: 0 })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'is_vip', required: false, xdefault: false })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.EPISODES, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.EPISODES);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.EPISODES, 'idx_ep_series_id', TablesDBIndexType.Key, ['series_id']);

  // catalog_items (Categories, Countries, Translators, Home Sections)
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.CATALOG_ITEMS,
    'Catalog Items',
    [Permission.read(Role.any())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.CATALOG_ITEMS, key: 'item_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.CATALOG_ITEMS, key: 'type', size: 32, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.CATALOG_ITEMS, key: 'name', size: 128, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.CATALOG_ITEMS, key: 'slug', size: 128, required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.CATALOG_ITEMS, key: 'sort_order', required: false, xdefault: 0 })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.CATALOG_ITEMS, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.CATALOG_ITEMS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.CATALOG_ITEMS, 'idx_cat_type', TablesDBIndexType.Key, ['type']);

  // watchlist
  await ensureTable(tablesDB, databaseId, COLLECTIONS.WATCHLIST, 'Watchlist', [], report.collectionsCreated);
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.WATCHLIST, key: 'watchlist_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.WATCHLIST, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.WATCHLIST, key: 'video_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.WATCHLIST, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.WATCHLIST);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.WATCHLIST, 'idx_wl_user_id', TablesDBIndexType.Key, ['user_id']);

  // momo_deposits
  await ensureTable(tablesDB, databaseId, COLLECTIONS.MOMO_DEPOSITS, 'MoMo Deposits', [], report.collectionsCreated);
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'deposit_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'user_email', size: 255, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'sender_name', size: 128, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'sender_phone', size: 32, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'provider', size: 32, required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'amount_rwf', required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'screenshot_file_id', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'status', size: 32, required: false, xdefault: 'pending' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'admin_note', size: 500, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'created_at', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.MOMO_DEPOSITS, key: 'reviewed_at', size: 64, required: false, xdefault: '' })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.MOMO_DEPOSITS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.MOMO_DEPOSITS, 'idx_dep_user', TablesDBIndexType.Key, ['user_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.MOMO_DEPOSITS, 'idx_dep_status', TablesDBIndexType.Key, ['status']);

  // vip_plans
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.VIP_PLANS,
    'VIP Plans',
    [Permission.read(Role.any())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIP_PLANS, key: 'plan_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIP_PLANS, key: 'name', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIP_PLANS, key: 'tagline', size: 200, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.VIP_PLANS, key: 'duration_days', required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.VIP_PLANS, key: 'price_rwf', required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIP_PLANS, key: 'features', size: 2000, required: true })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.VIP_PLANS, key: 'is_active', required: false, xdefault: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.VIP_PLANS, key: 'sort_order', required: false, xdefault: 0 })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.VIP_PLANS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.VIP_PLANS, 'idx_vip_plan_id', TablesDBIndexType.Unique, ['plan_id']);

  // support_messages
  await ensureTable(tablesDB, databaseId, COLLECTIONS.SUPPORT_MESSAGES, 'Support Messages', [], report.collectionsCreated);
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUPPORT_MESSAGES, key: 'message_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUPPORT_MESSAGES, key: 'user_id', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUPPORT_MESSAGES, key: 'name', size: 128, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUPPORT_MESSAGES, key: 'email', size: 255, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUPPORT_MESSAGES, key: 'subject', size: 200, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUPPORT_MESSAGES, key: 'message', size: 3000, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUPPORT_MESSAGES, key: 'status', size: 32, required: false, xdefault: 'open' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUPPORT_MESSAGES, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.SUPPORT_MESSAGES);

  // payout_requests
  await ensureTable(tablesDB, databaseId, COLLECTIONS.PAYOUT_REQUESTS, 'Payout Requests', [], report.collectionsCreated);
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYOUT_REQUESTS, key: 'payout_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYOUT_REQUESTS, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYOUT_REQUESTS, key: 'user_email', size: 255, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYOUT_REQUESTS, key: 'phone', size: 32, required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.PAYOUT_REQUESTS, key: 'amount_rwf', required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYOUT_REQUESTS, key: 'status', size: 32, required: false, xdefault: 'pending' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYOUT_REQUESTS, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.PAYOUT_REQUESTS);

  // folders
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.FOLDERS,
    'Folders',
    [Permission.read(Role.users())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.FOLDERS, key: 'folder_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.FOLDERS, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.FOLDERS, key: 'name', size: 128, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.FOLDERS, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.FOLDERS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.FOLDERS, 'idx_folder_id', TablesDBIndexType.Unique, ['folder_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.FOLDERS, 'idx_folder_user_id', TablesDBIndexType.Key, ['user_id']);

  // storage_plans
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.STORAGE_PLANS,
    'Storage Plans',
    [Permission.read(Role.any())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'plan_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'name', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'tagline', size: 160, required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'storage_bytes', required: true })),
    safeColumn(() => tablesDB.createFloatColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'price_monthly', required: true })),
    safeColumn(() => tablesDB.createFloatColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'price_yearly', required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'currency', size: 12, required: false, xdefault: 'USD' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'features', size: 2000, required: true })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'is_active', required: false, xdefault: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, key: 'sort_order', required: false, xdefault: 0 })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.STORAGE_PLANS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.STORAGE_PLANS, 'idx_plan_id', TablesDBIndexType.Unique, ['plan_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.STORAGE_PLANS, 'idx_sort_order', TablesDBIndexType.Key, ['sort_order']);

  // subscriptions
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.SUBSCRIPTIONS,
    'Subscriptions',
    [Permission.read(Role.users())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'subscription_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'plan_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'plan_name', size: 64, required: true })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'storage_bytes', required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'billing_cycle', size: 20, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'status', size: 32, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'provider', size: 32, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'started_at', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.SUBSCRIPTIONS, key: 'expires_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.SUBSCRIPTIONS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.SUBSCRIPTIONS, 'idx_sub_user_id', TablesDBIndexType.Key, ['user_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.SUBSCRIPTIONS, 'idx_sub_status', TablesDBIndexType.Key, ['status']);

  // payments
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.PAYMENTS,
    'Payments',
    [Permission.read(Role.users())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'payment_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'user_email', size: 255, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'plan_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'plan_name', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'billing_cycle', size: 20, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'provider', size: 32, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'provider_ref', size: 255, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createFloatColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'amount', required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'currency', size: 12, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'status', size: 32, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'failure_reason', size: 500, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'created_at', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PAYMENTS, key: 'verified_at', size: 64, required: false, xdefault: '' })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.PAYMENTS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.PAYMENTS, 'idx_payment_id', TablesDBIndexType.Unique, ['payment_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.PAYMENTS, 'idx_pay_user_id', TablesDBIndexType.Key, ['user_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.PAYMENTS, 'idx_pay_status', TablesDBIndexType.Key, ['status']);

  // video_views
  await ensureTable(tablesDB, databaseId, COLLECTIONS.VIDEO_VIEWS, 'Video Views', [], report.collectionsCreated);
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEO_VIEWS, key: 'view_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEO_VIEWS, key: 'video_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEO_VIEWS, key: 'viewer_id', size: 64, required: false, xdefault: 'anonymous' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEO_VIEWS, key: 'referrer', size: 255, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEO_VIEWS, key: 'user_agent', size: 255, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.VIDEO_VIEWS, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.VIDEO_VIEWS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.VIDEO_VIEWS, 'idx_view_video_id', TablesDBIndexType.Key, ['video_id']);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.VIDEO_VIEWS, 'idx_view_created_at', TablesDBIndexType.Key, ['created_at']);

  // notifications
  await ensureTable(
    tablesDB,
    databaseId,
    COLLECTIONS.NOTIFICATIONS,
    'Notifications',
    [Permission.read(Role.users())],
    report.collectionsCreated
  );
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.NOTIFICATIONS, key: 'notification_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.NOTIFICATIONS, key: 'user_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.NOTIFICATIONS, key: 'title', size: 160, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.NOTIFICATIONS, key: 'message', size: 1000, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.NOTIFICATIONS, key: 'type', size: 32, required: false, xdefault: 'info' })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.NOTIFICATIONS, key: 'is_read', required: false, xdefault: false })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.NOTIFICATIONS, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.NOTIFICATIONS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.NOTIFICATIONS, 'idx_notif_user_id', TablesDBIndexType.Key, ['user_id']);

  // admin_logs
  await ensureTable(tablesDB, databaseId, COLLECTIONS.ADMIN_LOGS, 'Admin Logs', [], report.collectionsCreated);
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.ADMIN_LOGS, key: 'log_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.ADMIN_LOGS, key: 'actor_id', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.ADMIN_LOGS, key: 'actor_email', size: 255, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.ADMIN_LOGS, key: 'action', size: 128, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.ADMIN_LOGS, key: 'target_type', size: 64, required: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.ADMIN_LOGS, key: 'target_id', size: 64, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.ADMIN_LOGS, key: 'details', size: 1000, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.ADMIN_LOGS, key: 'created_at', size: 64, required: true })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.ADMIN_LOGS);
  await safeIndex(tablesDB, databaseId, COLLECTIONS.ADMIN_LOGS, 'idx_log_created_at', TablesDBIndexType.Key, ['created_at']);

  // platform_settings
  await ensureTable(tablesDB, databaseId, COLLECTIONS.PLATFORM_SETTINGS, 'Platform Settings', [], report.collectionsCreated);
  await Promise.all([
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'site_name', size: 64, required: false, xdefault: 'RwaCinema' })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'max_upload_bytes', required: false, xdefault: 5368709120 })),
    safeColumn(() => tablesDB.createIntegerColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'default_free_bytes', required: false, xdefault: 2147483648 })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'allow_registrations', required: false, xdefault: true })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'maintenance_mode', required: false, xdefault: false })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'support_email', size: 255, required: false, xdefault: 'support@rwacinema.example.com' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'momo_business_name', size: 128, required: false, xdefault: 'RWACINEMA' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'momo_merchant_code', size: 64, required: false, xdefault: 'N/A' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'momo_support_phone', size: 64, required: false, xdefault: '+250794488831' })),
    safeColumn(() => tablesDB.createBooleanColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'finance_mode', required: false, xdefault: true })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'footer_quote', size: 500, required: false, xdefault: "Reba filime kw'isi hose filime zabasobanuza mukunda ndetse ntabwo mwakunze kubuntu" })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'footer_whatsapp', size: 255, required: false, xdefault: 'https://wa.me/250794488831' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'footer_youtube', size: 255, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'footer_instagram', size: 255, required: false, xdefault: '' })),
    safeColumn(() => tablesDB.createStringColumn({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, key: 'footer_tiktok', size: 255, required: false, xdefault: '' })),
  ]);
  await waitForColumnsAvailable(tablesDB, databaseId, COLLECTIONS.PLATFORM_SETTINGS);

  // 3. Storage Buckets
  const isBucketLimitError = (err: unknown): boolean => {
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    return msg.includes('maximum number of buckets') || (msg.includes('bucket') && msg.includes('limit'));
  };

  const isFileSizeLimitError = (err: unknown): boolean => {
    if (isBucketLimitError(err)) return false;
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    return msg.includes('maximum') || msg.includes('size');
  };

  const allMediaExtensions = ['mp4', 'webm', 'mov', 'mkv', 'm4v', 'avi', 'jpg', 'jpeg', 'png', 'webp'];
  let effectiveVideosBucketId = videosBucketId;

  try {
    await storage.getBucket({ bucketId: videosBucketId });
  } catch {
    try {
      await storage.createBucket({
        bucketId: videosBucketId,
        name: 'Media Vault',
        permissions: [Permission.create(Role.users()), Permission.read(Role.users())],
        fileSecurity: true,
        enabled: true,
        maximumFileSize: 5368709120,
        allowedFileExtensions: allMediaExtensions,
        compression: Compression.None,
        encryption: true,
        antivirus: true,
      });
      report.bucketsCreated.push(videosBucketId);
    } catch (err) {
      if (isFileSizeLimitError(err)) {
        try {
          await storage.createBucket({
            bucketId: videosBucketId,
            name: 'Media Vault',
            permissions: [Permission.create(Role.users()), Permission.read(Role.users())],
            fileSecurity: true,
            enabled: true,
            allowedFileExtensions: allMediaExtensions,
            compression: Compression.None,
            encryption: true,
            antivirus: true,
          });
          report.bucketsCreated.push(videosBucketId);
        } catch (retryErr) {
          if (isBucketLimitError(retryErr)) {
            const existing = await storage.listBuckets();
            if (existing.buckets.length > 0) {
              effectiveVideosBucketId = existing.buckets[0].$id;
            } else {
              throw retryErr;
            }
          } else if (!isAlreadyExistsError(retryErr)) {
            throw retryErr;
          }
        }
      } else if (isBucketLimitError(err)) {
        const existing = await storage.listBuckets();
        if (existing.buckets.length > 0) {
          effectiveVideosBucketId = existing.buckets[0].$id;
        } else {
          throw err;
        }
      } else if (!isAlreadyExistsError(err)) {
        throw err;
      }
    }
  }

  try {
    await storage.getBucket({ bucketId: thumbnailsBucketId });
  } catch {
    try {
      await storage.createBucket({
        bucketId: thumbnailsBucketId,
        name: 'Posters & Thumbnails',
        permissions: [Permission.create(Role.users()), Permission.read(Role.any())],
        fileSecurity: true,
        enabled: true,
        maximumFileSize: 10485760,
        allowedFileExtensions: ['jpg', 'jpeg', 'png', 'webp'],
        compression: Compression.None,
        encryption: true,
        antivirus: true,
      });
      report.bucketsCreated.push(thumbnailsBucketId);
    } catch (err) {
      if (isBucketLimitError(err)) {
        try {
          const vidBucket = await storage.getBucket({ bucketId: effectiveVideosBucketId });
          await storage.updateBucket({
            bucketId: effectiveVideosBucketId,
            name: vidBucket.name,
            permissions: vidBucket.$permissions,
            fileSecurity: vidBucket.fileSecurity,
            enabled: vidBucket.enabled,
            maximumFileSize: vidBucket.maximumFileSize || undefined,
            allowedFileExtensions: allMediaExtensions,
            encryption: vidBucket.encryption,
            antivirus: vidBucket.antivirus,
          });
        } catch {
          // non-fatal
        }
      } else if (!isAlreadyExistsError(err)) {
        throw err;
      }
    }
  }

  // 4. Seed Default Storage Plans
  for (const plan of DEFAULT_STORAGE_PLANS) {
    try {
      await tablesDB.getRow({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, rowId: plan.plan_id });
    } catch {
      try {
        await tablesDB.createRow({ databaseId, tableId: COLLECTIONS.STORAGE_PLANS, rowId: plan.plan_id, data: plan });
        report.plansSeeded += 1;
      } catch (err) {
        if (!isAlreadyExistsError(err)) throw err;
      }
    }
  }

  // 5. Seed Default VIP Plans (RWF)
  for (const plan of DEFAULT_VIP_PLANS) {
    try {
      await tablesDB.getRow({ databaseId, tableId: COLLECTIONS.VIP_PLANS, rowId: plan.plan_id });
    } catch {
      try {
        await tablesDB.createRow({ databaseId, tableId: COLLECTIONS.VIP_PLANS, rowId: plan.plan_id, data: plan });
      } catch (err) {
        if (!isAlreadyExistsError(err)) throw err;
      }
    }
  }

  // 6. Seed Default Catalog Taxonomies (Categories, Countries, Translators, Home Sections)
  const now = new Date().toISOString();
  for (const item of DEFAULT_CATALOG_TAXONOMIES) {
    try {
      await tablesDB.getRow({ databaseId, tableId: COLLECTIONS.CATALOG_ITEMS, rowId: item.item_id });
    } catch {
      try {
        await tablesDB.createRow({
          databaseId,
          tableId: COLLECTIONS.CATALOG_ITEMS,
          rowId: item.item_id,
          data: { ...item, created_at: now },
        });
      } catch (err) {
        if (!isAlreadyExistsError(err)) throw err;
      }
    }
  }

  // 7. Seed Default Platform Settings
  try {
    await tablesDB.getRow({ databaseId, tableId: COLLECTIONS.PLATFORM_SETTINGS, rowId: 'global' });
  } catch {
    try {
      await tablesDB.createRow({
        databaseId,
        tableId: COLLECTIONS.PLATFORM_SETTINGS,
        rowId: 'global',
        data: {
          site_name: 'RwaCinema',
          max_upload_bytes: 5368709120,
          default_free_bytes: 2147483648,
          allow_registrations: true,
          maintenance_mode: false,
          support_email: cfg.supportEmail,
          momo_business_name: 'RWACINEMA',
          momo_merchant_code: 'N/A',
          momo_support_phone: '+250794488831',
          finance_mode: true,
          footer_quote: "Reba filime kw'isi hose filime zabasobanuza mukunda ndetse ntabwo mwakunze kubuntu",
          footer_whatsapp: 'https://wa.me/250794488831',
          footer_youtube: '',
          footer_instagram: '',
          footer_tiktok: '',
        },
      });
    } catch (err) {
      if (!isAlreadyExistsError(err)) throw err;
    }
  }

  return report;
}

let upgradeRan = false;
export async function ensureCinemaSchemaOnce(): Promise<void> {
  if (upgradeRan) return;
  upgradeRan = true;
  try {
    await provisionAppwriteSchema();
  } catch (err) {
    upgradeRan = false;
    console.warn('Cinema schema upgrade check warning:', err instanceof Error ? err.message : err);
  }
}
