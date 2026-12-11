import crypto from 'node:crypto';
import { Account, Client, ID, type Models, Query, Storage, TablesDB, Users } from 'node-appwrite';
import { COLLECTIONS, getServerConfig, isAppwriteConfigured } from './config.ts';

export interface AppwriteAdminClients {
  client: Client;
  tablesDB: TablesDB;
  storage: Storage;
  users: Users;
}

export function createAdminClients(): AppwriteAdminClients {
  const cfg = getServerConfig();
  if (!isAppwriteConfigured()) {
    throw new Error('Backend server environment variables are not configured.');
  }

  const client = new Client()
    .setEndpoint(cfg.appwriteEndpoint)
    .setProject(cfg.appwriteProjectId)
    .setKey(cfg.appwriteApiKey);

  return {
    client,
    tablesDB: new TablesDB(client),
    storage: new Storage(client),
    users: new Users(client),
  };
}

export async function verifyAppwriteJWT(jwt: string): Promise<Models.User<Models.Preferences> | null> {
  if (!jwt || !isAppwriteConfigured()) return null;
  const cfg = getServerConfig();
  try {
    const userClient = new Client()
      .setEndpoint(cfg.appwriteEndpoint)
      .setProject(cfg.appwriteProjectId)
      .setJWT(jwt);
    const account = new Account(userClient);
    return await account.get();
  } catch {
    return null;
  }
}

export interface UserProfileDoc extends Models.Row {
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

function generateReceiverCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

function generateAffiliateCode(name: string): string {
  const clean = (name || 'RWA').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'RWA';
  return `${clean}${crypto.randomInt(100, 999)}`;
}

export async function getOrCreateUserProfile(
  authUser: Models.User<Models.Preferences>
): Promise<UserProfileDoc> {
  const cfg = getServerConfig();
  const { tablesDB } = createAdminClients();

  const existing = await tablesDB.listRows<UserProfileDoc>({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.USERS,
    queries: [Query.equal('user_id', authUser.$id), Query.limit(1)],
  });

  if (existing.rows.length > 0) {
    const row = existing.rows[0];
    // Backfill receiver_code / affiliate_code if missing on legacy profile
    const patch: Record<string, unknown> = {};
    if (!row.receiver_code) patch.receiver_code = generateReceiverCode();
    if (!row.affiliate_code) patch.affiliate_code = generateAffiliateCode(row.name);
    if (typeof row.wallet_balance !== 'number') patch.wallet_balance = 0;
    if (typeof row.affiliate_balance !== 'number') patch.affiliate_balance = 0;

    if (Object.keys(patch).length > 0) {
      try {
        return await tablesDB.updateRow<UserProfileDoc>({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.USERS,
          rowId: row.$id,
          data: patch,
        });
      } catch {
        return row;
      }
    }
    return row;
  }

  // Determine initial role: INITIAL_ADMIN_EMAIL or first user if no users exist yet
  let role: 'user' | 'admin' = 'user';
  const emailLower = (authUser.email || '').toLowerCase();
  if (cfg.initialAdminEmail && emailLower === cfg.initialAdminEmail) {
    role = 'admin';
  } else {
    try {
      const existingUsers = await tablesDB.listRows<UserProfileDoc>({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.USERS,
        queries: [Query.limit(1)],
      });
      if (existingUsers.total === 0) {
        role = 'admin';
      }
    } catch {
      // keep default user
    }
  }

  const now = new Date().toISOString();
  let defaultLimit = 2 * 1024 * 1024 * 1024;
  try {
    const settingsRes = await tablesDB.listRows({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.PLATFORM_SETTINGS,
      queries: [Query.limit(1)],
    });
    if (settingsRes.rows.length > 0 && typeof settingsRes.rows[0].default_free_bytes === 'number') {
      defaultLimit = settingsRes.rows[0].default_free_bytes;
    }
  } catch {
    // use 2GB default
  }

  const displayName = authUser.name || authUser.email.split('@')[0] || 'Member';
  const baseData = {
    user_id: authUser.$id,
    email: authUser.email,
    name: displayName,
    role,
    status: 'active' as const,
    plan_id: 'plan_free',
    plan_name: 'Free',
    storage_limit: defaultLimit,
    storage_used: 0,
    wallet_balance: 0,
    receiver_code: generateReceiverCode(),
    vip_expires_at: '',
    vip_plan_name: '',
    affiliate_code: generateAffiliateCode(displayName),
    referred_by: '',
    affiliate_balance: 0,
    avatar_url: '',
    created_at: now,
  };

  let created: UserProfileDoc;
  try {
    created = await tablesDB.createRow<UserProfileDoc>({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.USERS,
      rowId: authUser.$id,
      data: baseData,
    });
  } catch {
    // Fallback if new columns haven't finished provisioning yet
    created = await tablesDB.createRow<UserProfileDoc>({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.USERS,
      rowId: authUser.$id,
      data: {
        user_id: authUser.$id,
        email: authUser.email,
        name: displayName,
        role,
        status: 'active',
        plan_id: 'plan_free',
        plan_name: 'Free',
        storage_limit: defaultLimit,
        storage_used: 0,
        avatar_url: '',
        created_at: now,
      },
    });
  }

  // Welcome notification
  try {
    await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.NOTIFICATIONS,
      rowId: ID.unique(),
      data: {
        notification_id: ID.unique(),
        user_id: authUser.$id,
        title: 'Murakaza neza kuri RwaCinema',
        message: 'Konti yawe yafunguwe neza. Ushobora gushakisha filime, gushyiramo amafaranga kuri Wallet, cyangwa guhitamo VIP Plan.',
        type: 'info',
        is_read: false,
        created_at: now,
      },
    });
  } catch {
    // non-fatal
  }

  return created;
}

export async function recalculateUserStorage(userId: string): Promise<number> {
  const cfg = getServerConfig();
  const { tablesDB } = createAdminClients();

  let totalBytes = 0;
  let offset = 0;
  const limit = 100;

  while (true) {
    const res = await tablesDB.listRows({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIDEOS,
      queries: [
        Query.equal('user_id', userId),
        Query.notEqual('status', 'removed'),
        Query.limit(limit),
        Query.offset(offset),
      ],
    });
    for (const doc of res.rows) {
      totalBytes += Number(doc.file_size || 0);
    }
    if (res.rows.length < limit) break;
    offset += limit;
  }

  await tablesDB.updateRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.USERS,
    rowId: userId,
    data: {
      storage_used: totalBytes,
    },
  });

  return totalBytes;
}

export async function writeAdminLog(params: {
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId?: string;
  details?: string;
}): Promise<void> {
  const cfg = getServerConfig();
  const { tablesDB } = createAdminClients();
  const logId = ID.unique();
  try {
    await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.ADMIN_LOGS,
      rowId: logId,
      data: {
        log_id: logId,
        actor_id: params.actorId,
        actor_email: params.actorEmail,
        action: params.action,
        target_type: params.targetType,
        target_id: params.targetId || '',
        details: (params.details || '').slice(0, 1000),
        created_at: new Date().toISOString(),
      },
    });
  } catch {
    // non-fatal audit write
  }
}
