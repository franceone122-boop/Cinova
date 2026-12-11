import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ID, type Models, Query } from 'node-appwrite';
import {
  createAdminClients,
  getOrCreateUserProfile,
  recalculateUserStorage,
  type UserProfileDoc,
  verifyAppwriteJWT,
  writeAdminLog,
} from './server/appwrite.ts';
import {
  ALLOWED_VIDEO_MIME_TYPES,
  COLLECTIONS,
  DEFAULT_CATALOG_TAXONOMIES,
  DEFAULT_STORAGE_PLANS,
  DEFAULT_VIP_PLANS,
  getServerConfig,
  isAppwriteConfigured,
} from './server/config.ts';
import {
  type BillingCycle,
  initiatePayment,
  type PaymentProvider,
  verifyAndActivatePayment,
  verifyStripeWebhookSignature,
} from './server/payments.ts';
import { ensureCinemaSchemaOnce, provisionAppwriteSchema } from './server/provision.ts';
import {
  isValidId,
  sanitizeText,
  signUploadToken,
  signVideoAccessToken,
  verifyUploadToken,
  verifyVideoAccessToken,
} from './server/security.ts';

interface AuthedRequest extends Request {
  authUser?: Models.User<Models.Preferences>;
  userProfile?: UserProfileDoc;
}

interface VideoDoc extends Models.Row {
  video_id: string;
  user_id: string;
  owner_name: string;
  title: string;
  description?: string;
  file_id: string;
  video_url?: string;
  poster_url?: string;
  content_type?: string;
  category?: string;
  country?: string;
  translator?: string;
  release_year?: number;
  is_vip?: boolean;
  home_section?: string;
  quality_variants?: string;
  thumbnail_id?: string;
  folder_id?: string;
  mime_type: string;
  file_size: number;
  duration?: number;
  visibility: string;
  sharing_disabled?: boolean;
  views_count: number;
  status: string;
  created_at: string;
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!isAppwriteConfigured()) {
    res.status(503).json({ error: 'Cloud backend service is not configured yet.' });
    return;
  }

  const jwt = extractBearerToken(req);
  if (!jwt) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const authUser = await verifyAppwriteJWT(jwt);
  if (!authUser) {
    res.status(401).json({ error: 'Invalid or expired session.' });
    return;
  }

  try {
    const profile = await getOrCreateUserProfile(authUser);
    if (profile.status === 'suspended') {
      res.status(403).json({ error: 'Your account has been suspended. Please contact support.' });
      return;
    }
    req.authUser = authUser;
    req.userProfile = profile;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to load user profile.';
    res.status(500).json({ error: message });
  }
}

async function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  await requireAuth(req, res, () => {
    if (req.userProfile?.role !== 'admin') {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  });
}

async function optionalAuth(req: AuthedRequest): Promise<UserProfileDoc | null> {
  if (!isAppwriteConfigured()) return null;
  const jwt = extractBearerToken(req);
  if (!jwt) return null;
  const authUser = await verifyAppwriteJWT(jwt);
  if (!authUser) return null;
  try {
    return await getOrCreateUserProfile(authUser);
  } catch {
    return null;
  }
}

async function createServer(): Promise<void> {
  if (isAppwriteConfigured()) {
    void ensureCinemaSchemaOnce();
  }
  const app = express();
  app.set('trust proxy', 1);

  // Raw body webhook for Stripe signature verification MUST come before express.json()
  app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
    try {
      const sig = String(req.headers['stripe-signature'] || '');
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''));
      if (!verifyStripeWebhookSignature(rawBody, sig)) {
        res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
        return;
      }
      const event = JSON.parse(rawBody.toString('utf8')) as {
        type?: string;
        data?: { object?: { id?: string; metadata?: { payment_id?: string } } };
      };
      if (event.type === 'checkout.session.completed') {
        const paymentId = event.data?.object?.metadata?.payment_id;
        const sessionId = event.data?.object?.id;
        if (paymentId && isValidId(paymentId)) {
          await verifyAndActivatePayment({ paymentId, stripeSessionId: sessionId });
        }
      }
      res.json({ received: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Webhook error' });
    }
  });

  app.use(express.json({ limit: '2mb' }));

  async function resolveEffectiveBuckets(): Promise<{
    videosBucketId: string;
    thumbnailsBucketId: string;
    maxFileSizeBytes: number;
  }> {
    const cfg = getServerConfig();
    let videosBucketId = cfg.videosBucketId;
    let thumbnailsBucketId = cfg.thumbnailsBucketId;
    let maxFileSizeBytes = 0;
    if (!isAppwriteConfigured()) {
      return { videosBucketId, thumbnailsBucketId, maxFileSizeBytes };
    }
    try {
      const { storage } = createAdminClients();
      try {
        const videoBucket = await storage.getBucket({ bucketId: cfg.videosBucketId });
        if (typeof videoBucket.maximumFileSize === 'number' && videoBucket.maximumFileSize > 0) {
          maxFileSizeBytes = videoBucket.maximumFileSize;
        }
      } catch {
        const list = await storage.listBuckets().catch(() => null);
        if (list && list.buckets.length > 0) {
          videosBucketId = list.buckets[0].$id;
          if (typeof list.buckets[0].maximumFileSize === 'number' && list.buckets[0].maximumFileSize > 0) {
            maxFileSizeBytes = list.buckets[0].maximumFileSize;
          }
        }
      }
      try {
        await storage.getBucket({ bucketId: cfg.thumbnailsBucketId });
      } catch {
        thumbnailsBucketId = videosBucketId;
      }
    } catch {
      // keep config defaults
    }
    return { videosBucketId, thumbnailsBucketId, maxFileSizeBytes };
  }

  // Public runtime configuration (never returns secret keys)
  app.get('/api/config', async (_req, res) => {
    const cfg = getServerConfig();
    let schemaReady = false;
    let buckets = {
      videosBucketId: cfg.videosBucketId,
      thumbnailsBucketId: cfg.thumbnailsBucketId,
      maxFileSizeBytes: 0,
    };

    if (isAppwriteConfigured()) {
      try {
        const { tablesDB } = createAdminClients();
        await tablesDB.getTable({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIDEOS,
        });
        schemaReady = true;
        buckets = await resolveEffectiveBuckets();
      } catch {
        schemaReady = false;
      }
    }

    res.json({
      configured: isAppwriteConfigured(),
      schemaReady,
      endpoint: cfg.appwriteEndpoint,
      projectId: cfg.appwriteProjectId,
      databaseId: cfg.databaseId,
      videosBucketId: buckets.videosBucketId,
      thumbnailsBucketId: buckets.thumbnailsBucketId,
      maxFileSizeBytes: buckets.maxFileSizeBytes,
      supportEmail: cfg.supportEmail,
      providers: {
        stripe: Boolean(cfg.stripeSecretKey),
        flutterwave: Boolean(cfg.flutterwaveSecretKey),
        mobile_money: Boolean(cfg.momoApiUser && cfg.momoApiKey && cfg.momoSubscriptionKey),
      },
    });
  });

  // Provision Appwrite schema (requires configured server key or explicit admin/setup key)
  app.post('/api/setup/provision', async (req: AuthedRequest, res) => {
    try {
      const cfg = getServerConfig();
      const body = (req.body || {}) as {
        endpoint?: string;
        projectId?: string;
        apiKey?: string;
        databaseId?: string;
        videosBucketId?: string;
        thumbnailsBucketId?: string;
      };

      // If Appwrite is already configured on the server, require an admin JWT OR matching server API key
      if (isAppwriteConfigured()) {
        const keyBuf = typeof body.apiKey === 'string' ? Buffer.from(body.apiKey) : Buffer.alloc(0);
        const cfgKeyBuf = Buffer.from(cfg.appwriteApiKey);
        const hasKey =
          keyBuf.length > 0 &&
          keyBuf.length === cfgKeyBuf.length &&
          crypto.timingSafeEqual(keyBuf, cfgKeyBuf);
        if (!hasKey) {
          const caller = await optionalAuth(req);
          if (!caller || caller.role !== 'admin') {
            // Allow first-time provisioning if videos table doesn't exist or plans haven't been seeded yet
            let alreadyProvisioned = false;
            try {
              const { tablesDB } = createAdminClients();
              await tablesDB.getTable({
                databaseId: cfg.databaseId,
                tableId: COLLECTIONS.VIDEOS,
              });
              const plans = await tablesDB.listRows({
                databaseId: cfg.databaseId,
                tableId: COLLECTIONS.STORAGE_PLANS,
                queries: [Query.limit(1)],
              });
              alreadyProvisioned = plans.total > 0;
            } catch {
              alreadyProvisioned = false;
            }
            if (alreadyProvisioned) {
              res.status(403).json({ error: 'Only an administrator can re-run schema provisioning.' });
              return;
            }
          }
        }
      }

      const report = await provisionAppwriteSchema(
        body.apiKey
          ? {
              endpoint: body.endpoint,
              projectId: body.projectId,
              apiKey: body.apiKey,
              databaseId: body.databaseId,
              videosBucketId: body.videosBucketId,
              thumbnailsBucketId: body.thumbnailsBucketId,
            }
          : undefined
      );

      res.json({ ok: true, report });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Backend provisioning failed.',
      });
    }
  });

  // Storage plans (reads from database if provisioned, otherwise returns default plan catalog)
  app.get('/api/plans', async (_req, res) => {
    if (!isAppwriteConfigured()) {
      res.json({ plans: DEFAULT_STORAGE_PLANS, source: 'catalog' });
      return;
    }
    const cfg = getServerConfig();
    try {
      const { tablesDB } = createAdminClients();
      const list = await tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.STORAGE_PLANS,
        queries: [Query.equal('is_active', true), Query.orderAsc('sort_order'), Query.limit(25)],
      });
      const sanitizedRows = list.rows.map((row) => ({
        ...row,
        features:
          typeof row.features === 'string'
            ? row.features.replace(/Appwrite storage/gi, 'cloud storage')
            : row.features,
      }));
      res.json({
        plans: sanitizedRows.length > 0 ? sanitizedRows : DEFAULT_STORAGE_PLANS,
        source: sanitizedRows.length > 0 ? 'database' : 'catalog',
      });
    } catch {
      res.json({ plans: DEFAULT_STORAGE_PLANS, source: 'catalog' });
    }
  });

  // Sync user profile on login/load
  app.post('/api/auth/sync', requireAuth, async (req: AuthedRequest, res) => {
    res.json({ profile: req.userProfile });
  });

  app.patch('/api/profile', requireAuth, async (req: AuthedRequest, res) => {
    const name = sanitizeText(req.body?.name, 120);
    if (!name) {
      res.status(400).json({ error: 'Display name is required.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB, users } = createAdminClients();
    try {
      await users.updateName({ userId: req.userProfile!.user_id, name });
      const updated = await tablesDB.updateRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.USERS,
        rowId: req.userProfile!.$id,
        data: { name },
      });
      res.json({ profile: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Profile update failed.' });
    }
  });

  // User Dashboard Data
  app.get('/api/dashboard', requireAuth, async (req: AuthedRequest, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const userId = req.userProfile!.user_id;

    try {
      const [videosRes, foldersRes, subsRes, notifsRes] = await Promise.all([
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIDEOS,
          queries: [
            Query.equal('user_id', userId),
            Query.notEqual('status', 'removed'),
            Query.orderDesc('$createdAt'),
            Query.limit(100),
          ],
        }),
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.FOLDERS,
          queries: [Query.equal('user_id', userId), Query.orderAsc('name'), Query.limit(100)],
        }),
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.SUBSCRIPTIONS,
          queries: [
            Query.equal('user_id', userId),
            Query.equal('status', 'active'),
            Query.orderDesc('$createdAt'),
            Query.limit(1),
          ],
        }),
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.NOTIFICATIONS,
          queries: [Query.equal('user_id', userId), Query.orderDesc('$createdAt'), Query.limit(20)],
        }),
      ]);

      const videos = videosRes.rows;
      const totalViews = videos.reduce((acc, v) => acc + Number(v.views_count || 0), 0);
      const computedUsed = videos.reduce((acc, v) => acc + Number(v.file_size || 0), 0);

      // Sync storage_used if drifted
      if (computedUsed !== Number(req.userProfile!.storage_used || 0)) {
        await tablesDB.updateRow({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.USERS,
          rowId: req.userProfile!.$id,
          data: { storage_used: computedUsed },
        });
      }

      res.json({
        profile: { ...req.userProfile, storage_used: computedUsed },
        stats: {
          totalVideos: videosRes.total,
          totalViews,
          storageUsed: computedUsed,
          storageLimit: Number(req.userProfile!.storage_limit),
        },
        videos,
        folders: foldersRes.rows,
        subscription: subsRes.rows[0] || null,
        notifications: notifsRes.rows,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load dashboard.' });
    }
  });

  // Folders CRUD
  app.post('/api/folders', requireAuth, async (req: AuthedRequest, res) => {
    const name = sanitizeText(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Folder name is required.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const folderId = `fld_${ID.unique()}`;
    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.FOLDERS,
      rowId: folderId,
      data: {
        folder_id: folderId,
        user_id: req.userProfile!.user_id,
        name,
        created_at: new Date().toISOString(),
      },
    });
    res.status(201).json({ folder: doc });
  });

  app.delete('/api/folders/:id', requireAuth, async (req: AuthedRequest, res) => {
    const folderId = req.params.id;
    if (!isValidId(folderId)) {
      res.status(400).json({ error: 'Invalid folder ID.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    try {
      const folder = await tablesDB.getRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.FOLDERS,
        rowId: folderId,
      });
      if (folder.user_id !== req.userProfile!.user_id) {
        res.status(403).json({ error: 'Unauthorized.' });
        return;
      }
      // Unassign videos in this folder
      const videos = await tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIDEOS,
        queries: [
          Query.equal('folder_id', folderId),
          Query.equal('user_id', req.userProfile!.user_id),
          Query.limit(100),
        ],
      });
      for (const vid of videos.rows) {
        await tablesDB.updateRow({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIDEOS,
          rowId: vid.$id,
          data: { folder_id: '' },
        });
      }
      await tablesDB.deleteRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.FOLDERS,
        rowId: folderId,
      });
      res.json({ ok: true });
    } catch {
      res.status(404).json({ error: 'Folder not found.' });
    }
  });

  // Prepare upload: validates MIME type, file size, and enforces user storage quota
  app.post('/api/videos/prepare-upload', requireAuth, async (req: AuthedRequest, res) => {
    const fileSize = Number(req.body?.fileSize || 0);
    const mimeType = String(req.body?.mimeType || '').toLowerCase();
    const fileId = sanitizeText(req.body?.fileId || ID.unique(), 64);

    if (!isValidId(fileId)) {
      res.status(400).json({ error: 'Invalid file ID.' });
      return;
    }

    if (!ALLOWED_VIDEO_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        error: 'Unsupported video format. Allowed: MP4, WebM, MOV, MKV, AVI, OGG.',
      });
      return;
    }

    if (!Number.isFinite(fileSize) || fileSize <= 0) {
      res.status(400).json({ error: 'Invalid file size.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    let maxUploadBytes = 5 * 1024 * 1024 * 1024;
    try {
      const settings = await tablesDB.getRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.PLATFORM_SETTINGS,
        rowId: 'global',
      });
      if (typeof settings.max_upload_bytes === 'number' && settings.max_upload_bytes > 0) {
        maxUploadBytes = settings.max_upload_bytes;
      }
    } catch {
      // default 5GB
    }

    const buckets = await resolveEffectiveBuckets();
    const effectiveMaxBytes =
      buckets.maxFileSizeBytes > 0 ? Math.min(maxUploadBytes, buckets.maxFileSizeBytes) : maxUploadBytes;

    if (fileSize > effectiveMaxBytes) {
      const limitMb = Math.round(effectiveMaxBytes / (1024 * 1024));
      const fileMb = Math.round(fileSize / (1024 * 1024));
      res.status(400).json({
        error: `This video (${fileMb} MB) exceeds the current per-file storage limit of ${limitMb} MB. Upload a clip under ${limitMb} MB.`,
      });
      return;
    }

    const currentUsed = await recalculateUserStorage(req.userProfile!.user_id);
    const limit = Number(req.userProfile!.storage_limit);
    if (currentUsed + fileSize > limit) {
      res.status(403).json({
        error: 'Insufficient storage space. Upgrade your storage plan to upload this video.',
      });
      return;
    }

    const uploadToken = signUploadToken(req.userProfile!.user_id, fileId, fileSize, mimeType);
    res.json({
      uploadToken,
      fileId,
      bucketId: buckets.videosBucketId,
      maxFileSizeBytes: effectiveMaxBytes,
    });
  });

  // Finalize upload: verifies real file in Appwrite Storage and creates Video document
  app.post('/api/videos/finalize', requireAuth, async (req: AuthedRequest, res) => {
    const { fileId, uploadToken, title, description, visibility, folderId, thumbnailId, duration, qualityVariants } =
      req.body || {};

    if (!isValidId(fileId) || typeof uploadToken !== 'string') {
      res.status(400).json({ error: 'Invalid upload confirmation parameters.' });
      return;
    }

    const verified = verifyUploadToken(uploadToken, req.userProfile!.user_id, fileId);
    if (!verified) {
      res.status(403).json({ error: 'Upload authorization token is invalid or expired.' });
      return;
    }

    const cleanTitle = sanitizeText(title, 200);
    if (!cleanTitle) {
      res.status(400).json({ error: 'Video title is required.' });
      return;
    }

    const cleanVisibility = ['public', 'unlisted', 'private'].includes(visibility)
      ? visibility
      : 'unlisted';

    const cfg = getServerConfig();
    const { tablesDB, storage } = createAdminClients();
    const buckets = await resolveEffectiveBuckets();

    // Verify file exists in Appwrite Storage and check actual byte size
    let storedFile: Models.File;
    try {
      storedFile = await storage.getFile({ bucketId: buckets.videosBucketId, fileId });
    } catch {
      res.status(400).json({ error: 'Uploaded video file was not found in cloud storage.' });
      return;
    }

    const actualSize = Number(storedFile.sizeOriginal || verified.fileSize);
    const currentUsed = await recalculateUserStorage(req.userProfile!.user_id);
    const limit = Number(req.userProfile!.storage_limit);

    if (currentUsed + actualSize > limit) {
      // Remove file if user somehow exceeded quota concurrently
      try {
        await storage.deleteFile({ bucketId: buckets.videosBucketId, fileId });
      } catch {
        // ignore
      }
      res.status(403).json({ error: 'Storage quota exceeded.' });
      return;
    }

    const videoId = `vid_${ID.unique()}`;
    const shareToken = crypto.randomBytes(16).toString('hex');
    const now = new Date().toISOString();

    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIDEOS,
      rowId: videoId,
      data: {
        video_id: videoId,
        user_id: req.userProfile!.user_id,
        owner_name: req.userProfile!.name,
        title: cleanTitle,
        description: sanitizeText(description, 5000),
        file_id: fileId,
        quality_variants: typeof qualityVariants === 'string' ? qualityVariants.slice(0, 2000) : '[]',
        thumbnail_id: isValidId(thumbnailId) ? thumbnailId : '',
        folder_id: isValidId(folderId) ? folderId : '',
        mime_type: storedFile.mimeType || verified.mimeType,
        file_size: actualSize,
        duration: Number.isFinite(Number(duration)) ? Math.max(0, Math.round(Number(duration))) : 0,
        visibility: cleanVisibility,
        sharing_disabled: false,
        share_token: shareToken,
        views_count: 0,
        status: 'ready',
        created_at: now,
        updated_at: now,
      },
    });

    await recalculateUserStorage(req.userProfile!.user_id);

    res.status(201).json({ video: doc });
  });

  // Update video metadata & privacy settings
  app.patch('/api/videos/:id', requireAuth, async (req: AuthedRequest, res) => {
    const videoId = req.params.id;
    if (!isValidId(videoId)) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    let video: VideoDoc;
    try {
      video = await tablesDB.getRow<VideoDoc>({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIDEOS,
        rowId: videoId,
      });
    } catch {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    if (video.user_id !== req.userProfile!.user_id && req.userProfile!.role !== 'admin') {
      res.status(403).json({ error: 'You do not have permission to edit this video.' });
      return;
    }

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (typeof req.body?.title === 'string') {
      const t = sanitizeText(req.body.title, 200);
      if (!t) {
        res.status(400).json({ error: 'Title cannot be empty.' });
        return;
      }
      patch.title = t;
    }
    if (typeof req.body?.description === 'string') {
      patch.description = sanitizeText(req.body.description, 5000);
    }
    if (['public', 'unlisted', 'private'].includes(req.body?.visibility)) {
      patch.visibility = req.body.visibility;
    }
    if (typeof req.body?.sharing_disabled === 'boolean') {
      patch.sharing_disabled = req.body.sharing_disabled;
    }
    if (typeof req.body?.folder_id === 'string') {
      patch.folder_id = req.body.folder_id === '' ? '' : isValidId(req.body.folder_id) ? req.body.folder_id : video.folder_id;
    }
    if (typeof req.body?.thumbnail_id === 'string' && (req.body.thumbnail_id === '' || isValidId(req.body.thumbnail_id))) {
      patch.thumbnail_id = req.body.thumbnail_id;
    }

    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIDEOS,
      rowId: videoId,
      data: patch,
    });
    res.json({ video: updated });
  });

  // Delete video and reclaim storage
  app.delete('/api/videos/:id', requireAuth, async (req: AuthedRequest, res) => {
    const videoId = req.params.id;
    if (!isValidId(videoId)) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB, storage } = createAdminClients();

    let video: VideoDoc;
    try {
      video = await tablesDB.getRow<VideoDoc>({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIDEOS,
        rowId: videoId,
      });
    } catch {
      res.status(404).json({ error: 'Video not found.' });
      return;
    }

    if (video.user_id !== req.userProfile!.user_id && req.userProfile!.role !== 'admin') {
      res.status(403).json({ error: 'Unauthorized.' });
      return;
    }

    // Delete video file & thumbnail from Appwrite Storage
    const buckets = await resolveEffectiveBuckets();
    if (video.file_id) {
      try {
        await storage.deleteFile({ bucketId: buckets.videosBucketId, fileId: String(video.file_id) });
      } catch {
        // file may already be deleted
      }
    }
    if (video.thumbnail_id) {
      try {
        await storage.deleteFile({ bucketId: buckets.thumbnailsBucketId, fileId: String(video.thumbnail_id) });
      } catch {
        try {
          await storage.deleteFile({ bucketId: buckets.videosBucketId, fileId: String(video.thumbnail_id) });
        } catch {
          // ignore
        }
      }
    }

    await tablesDB.deleteRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIDEOS,
      rowId: videoId,
    });
    await recalculateUserStorage(String(video.user_id));

    if (req.userProfile!.role === 'admin' && video.user_id !== req.userProfile!.user_id) {
      await writeAdminLog({
        actorId: req.userProfile!.user_id,
        actorEmail: req.userProfile!.email,
        action: 'ADMIN_DELETED_VIDEO',
        targetType: 'video',
        targetId: videoId,
        details: `Deleted "${video.title}" owned by ${video.owner_name}`,
      });
    }

    res.json({ ok: true });
  });

  // Video watch metadata + signed stream URL (no login needed for public/unlisted)
  app.get('/api/videos/:id/meta', async (req: AuthedRequest, res) => {
    const videoId = req.params.id;
    if (!isValidId(videoId)) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }
    if (!isAppwriteConfigured()) {
      res.status(503).json({ error: 'Cloud backend service is not configured.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();

    let video: VideoDoc;
    try {
      video = await tablesDB.getRow<VideoDoc>({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIDEOS,
        rowId: videoId,
      });
    } catch {
      res.status(404).json({ error: 'Video not found or has been removed.' });
      return;
    }

    if (video.status === 'removed') {
      res.status(404).json({ error: 'This video is no longer available.' });
      return;
    }

    const viewer = await optionalAuth(req);
    const isOwnerOrAdmin =
      Boolean(viewer) && (viewer!.user_id === video.user_id || viewer!.role === 'admin');

    if (video.sharing_disabled && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Sharing has been disabled by the video owner.' });
      return;
    }

    if (video.visibility === 'private' && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'This video is private. Sign in as the owner to watch.' });
      return;
    }

    const primaryToken = signVideoAccessToken({
      videoId: video.$id,
      fileId: String(video.file_id),
      viewerId: viewer?.user_id || 'guest',
    });

    let variants: Array<{ label: string; streamUrl: string }> = [];
    try {
      const parsed = JSON.parse(String(video.quality_variants || '[]')) as Array<{
        label: string;
        fileId: string;
      }>;
      if (Array.isArray(parsed) && parsed.length > 0) {
        variants = parsed
          .filter((v) => v.label && isValidId(v.fileId))
          .map((v) => ({
            label: v.label,
            streamUrl: `/api/videos/${video.$id}/stream?vt=${encodeURIComponent(
              signVideoAccessToken({
                videoId: video.$id,
                fileId: v.fileId,
                viewerId: viewer?.user_id || 'guest',
              })
            )}`,
          }));
      }
    } catch {
      variants = [];
    }

    res.json({
      video: {
        $id: video.$id,
        video_id: video.video_id,
        title: video.title,
        description: video.description,
        owner_name: video.owner_name,
        visibility: video.visibility,
        sharing_disabled: Boolean(video.sharing_disabled),
        views_count: Number(video.views_count || 0),
        file_size: Number(video.file_size || 0),
        mime_type: video.mime_type,
        thumbnail_id: video.thumbnail_id || '',
        created_at: video.created_at,
        isOwner: isOwnerOrAdmin,
      },
      streamUrl: `/api/videos/${video.$id}/stream?vt=${encodeURIComponent(primaryToken)}`,
      variants,
    });
  });

  // Record a real view
  app.post('/api/videos/:id/view', async (req: AuthedRequest, res) => {
    const videoId = req.params.id;
    if (!isValidId(videoId) || !isAppwriteConfigured()) {
      res.status(400).json({ error: 'Invalid request.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    try {
      const video = await tablesDB.getRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIDEOS,
        rowId: videoId,
      });
      const viewer = await optionalAuth(req);
      const isOwner = Boolean(viewer && viewer.user_id === video.user_id);
      if (video.visibility === 'private' && !isOwner) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const viewId = ID.unique();
      await Promise.all([
        tablesDB.createRow({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIDEO_VIEWS,
          rowId: viewId,
          data: {
            view_id: viewId,
            video_id: videoId,
            viewer_id: viewer?.user_id || 'anonymous',
            referrer: sanitizeText(req.headers.referer || '', 255),
            user_agent: sanitizeText(req.headers['user-agent'] || '', 255),
            created_at: new Date().toISOString(),
          },
        }),
        tablesDB.updateRow({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIDEOS,
          rowId: videoId,
          data: {
            views_count: Number(video.views_count || 0) + 1,
          },
        }),
      ]);
      res.json({ ok: true, views_count: Number(video.views_count || 0) + 1 });
    } catch {
      res.status(404).json({ error: 'Video not found.' });
    }
  });

  // HTTP Range Streaming Proxy (supports seeking, scrubbing, and blocks unauthorized access)
  app.get('/api/videos/:id/stream', async (req, res) => {
    const videoId = req.params.id;
    const token = String(req.query.vt || '');

    if (!isValidId(videoId) || !token) {
      res.status(401).json({ error: 'Missing video access token.' });
      return;
    }

    const payload = verifyVideoAccessToken(token, videoId);
    if (!payload) {
      res.status(403).json({ error: 'Invalid or expired video stream token.' });
      return;
    }

    const cfg = getServerConfig();
    const { storage } = createAdminClients();
    const buckets = await resolveEffectiveBuckets();

    try {
      const fileMeta = await storage.getFile({
        bucketId: buckets.videosBucketId,
        fileId: payload.fileId,
      });

      const totalSize = Number(fileMeta.sizeOriginal);
      const mimeType = fileMeta.mimeType || 'video/mp4';
      const rangeHeader = req.headers.range;

      const appwriteFileUrl = `${cfg.appwriteEndpoint}/storage/buckets/${buckets.videosBucketId}/files/${payload.fileId}/view`;

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }
        const start = parseInt(match[1], 10);
        const requestedEnd = match[2] ? parseInt(match[2], 10) : Math.min(start + 4 * 1024 * 1024 - 1, totalSize - 1);
        const end = Math.min(requestedEnd, totalSize - 1);

        if (start >= totalSize || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }

        const chunkSize = end - start + 1;
        const upstream = await fetch(appwriteFileUrl, {
          headers: {
            'X-Appwrite-Project': cfg.appwriteProjectId,
            'X-Appwrite-Key': cfg.appwriteApiKey,
            Range: `bytes=${start}-${end}`,
          },
        });

        if (!upstream.ok && upstream.status !== 206) {
          res.status(upstream.status).json({ error: 'Upstream storage stream failed.' });
          return;
        }

        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Length', String(chunkSize));
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Disposition', 'inline');
        res.setHeader('Cache-Control', 'private, max-age=1800');

        if (upstream.body) {
          const reader = upstream.body.getReader();
          const pump = async (): Promise<void> => {
            while (true) {
              const { done, value } = await reader.read();
              if (done) {
                res.end();
                break;
              }
              if (!res.write(value)) {
                await new Promise<void>((resolve) => res.once('drain', resolve));
              }
            }
          };
          await pump();
          return;
        }
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.send(buf);
        return;
      }

      // Initial non-range request
      const upstream = await fetch(appwriteFileUrl, {
        headers: {
          'X-Appwrite-Project': cfg.appwriteProjectId,
          'X-Appwrite-Key': cfg.appwriteApiKey,
        },
      });

      res.status(200);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Length', String(totalSize));
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'private, max-age=1800');

      if (upstream.body) {
        const reader = upstream.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            res.end();
            break;
          }
          if (!res.write(value)) {
            await new Promise<void>((resolve) => res.once('drain', resolve));
          }
        }
        return;
      }
      res.send(Buffer.from(await upstream.arrayBuffer()));
    } catch {
      if (!res.headersSent) {
        res.status(404).json({ error: 'Stream source unavailable.' });
      }
    }
  });

  // Thumbnail proxy
  app.get('/api/thumbnails/:fileId', async (req, res) => {
    const fileId = req.params.fileId;
    if (!isValidId(fileId) || !isAppwriteConfigured()) {
      res.status(404).end();
      return;
    }
    const cfg = getServerConfig();
    const buckets = await resolveEffectiveBuckets();
    const bucketCandidates = Array.from(
      new Set([buckets.thumbnailsBucketId, buckets.videosBucketId, cfg.thumbnailsBucketId, cfg.videosBucketId])
    );

    for (const bucketId of bucketCandidates) {
      try {
        const upstream = await fetch(
          `${cfg.appwriteEndpoint}/storage/buckets/${bucketId}/files/${fileId}/view`,
          {
            headers: {
              'X-Appwrite-Project': cfg.appwriteProjectId,
              'X-Appwrite-Key': cfg.appwriteApiKey,
            },
          }
        );
        if (upstream.ok) {
          res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(Buffer.from(await upstream.arrayBuffer()));
          return;
        }
      } catch {
        // try next bucket candidate
      }
    }
    res.status(404).end();
  });

  // Billing & Storage Payments
  app.get('/api/billing/history', requireAuth, async (req: AuthedRequest, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const userId = req.userProfile!.user_id;

    const [subs, pays] = await Promise.all([
      tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.SUBSCRIPTIONS,
        queries: [Query.equal('user_id', userId), Query.orderDesc('$createdAt'), Query.limit(20)],
      }),
      tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.PAYMENTS,
        queries: [Query.equal('user_id', userId), Query.orderDesc('$createdAt'), Query.limit(50)],
      }),
    ]);

    res.json({
      subscriptions: subs.rows,
      payments: pays.rows,
    });
  });

  app.post('/api/payments/initiate', requireAuth, async (req: AuthedRequest, res) => {
    const { planId, billingCycle, provider, phoneNumber } = req.body || {};
    if (!isValidId(planId)) {
      res.status(400).json({ error: 'Invalid storage plan ID.' });
      return;
    }
    const cycle: BillingCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
    const prov: PaymentProvider = ['stripe', 'flutterwave', 'mobile_money'].includes(provider)
      ? provider
      : 'stripe';

    try {
      const result = await initiatePayment({
        userId: req.userProfile!.user_id,
        userEmail: req.userProfile!.email,
        userName: req.userProfile!.name,
        planId,
        billingCycle: cycle,
        provider: prov,
        phoneNumber: typeof phoneNumber === 'string' ? phoneNumber : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to initiate payment.',
      });
    }
  });

  app.post('/api/payments/verify', requireAuth, async (req: AuthedRequest, res) => {
    const { paymentId, transactionId, sessionId } = req.body || {};
    if (!isValidId(paymentId)) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    try {
      const payDoc = await tablesDB.getRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.PAYMENTS,
        rowId: paymentId,
      });
      if (payDoc.user_id !== req.userProfile!.user_id && req.userProfile!.role !== 'admin') {
        res.status(403).json({ error: 'Unauthorized.' });
        return;
      }

      const result = await verifyAndActivatePayment({
        paymentId,
        providerTransactionId: typeof transactionId === 'string' ? transactionId : undefined,
        stripeSessionId: typeof sessionId === 'string' ? sessionId : undefined,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Payment verification failed.',
      });
    }
  });

  app.post('/api/webhooks/flutterwave', async (req, res) => {
    const cfg = getServerConfig();
    const hash = String(req.headers['verif-hash'] || '');
    if (!cfg.flutterwaveSecretHash || hash !== cfg.flutterwaveSecretHash) {
      res.status(401).json({ error: 'Invalid signature.' });
      return;
    }
    const paymentId = req.body?.data?.meta?.payment_id;
    const txId = req.body?.data?.id ? String(req.body.data.id) : undefined;
    if (paymentId && isValidId(paymentId) && txId) {
      await verifyAndActivatePayment({ paymentId, providerTransactionId: txId }).catch(() => {});
    }
    res.json({ received: true });
  });

  app.post('/api/notifications/read', requireAuth, async (req: AuthedRequest, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const notifs = await tablesDB.listRows({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.NOTIFICATIONS,
      queries: [
        Query.equal('user_id', req.userProfile!.user_id),
        Query.equal('is_read', false),
        Query.limit(50),
      ],
    });
    await Promise.all(
      notifs.rows.map((n) =>
        tablesDB.updateRow({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.NOTIFICATIONS,
          rowId: n.$id,
          data: { is_read: true },
        })
      )
    );
    res.json({ ok: true });
  });

  // Contact & Support
  app.post('/api/support/contact', async (req: AuthedRequest, res) => {
    const name = sanitizeText(req.body?.name, 120);
    const email = sanitizeText(req.body?.email, 255);
    const subject = sanitizeText(req.body?.subject, 180);
    const message = sanitizeText(req.body?.message, 3000);

    if (!name || !email || !email.includes('@') || !subject || !message) {
      res.status(400).json({ error: 'Uzuza amazina, imeyili, umutwe w’ubutumwa, n’ubutumwa bwawe.' });
      return;
    }

    const viewer = await optionalAuth(req);
    const msgId = `msg_${ID.unique()}`;
    if (isAppwriteConfigured()) {
      const cfg = getServerConfig();
      const { tablesDB } = createAdminClients();
      try {
        await tablesDB.createRow({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.SUPPORT_MESSAGES,
          rowId: msgId,
          data: {
            message_id: msgId,
            user_id: viewer?.user_id || '',
            name,
            email,
            subject,
            message,
            status: 'open',
            created_at: new Date().toISOString(),
          },
        });
      } catch {
        // fallback handled by admin log
      }
      await writeAdminLog({
        actorId: viewer?.user_id || 'support_form',
        actorEmail: email,
        action: 'SUPPORT_TICKET_SUBMITTED',
        targetType: 'support',
        targetId: msgId,
        details: `[${subject}] from ${name}: ${message}`,
      });
    }

    res.json({
      ok: true,
      message: 'Ubutumwa bwawe bwoherejwe neza. Turagusubiza vuba!',
    });
  });

  // --------------------------------------------------------------------------
  // RwaCinema Public & Member API Routes
  // --------------------------------------------------------------------------
  async function getPublicSiteSettings() {
    const cfg = getServerConfig();
    const defaults = {
      site_name: 'RwaCinema',
      support_email: cfg.supportEmail,
      momo_business_name: 'RWACINEMA',
      momo_merchant_code: 'N/A',
      momo_support_phone: '+250794488831',
      footer_quote: "Reba filime kw'isi hose filime zabasobanuza mukunda ndetse ntabwo mwakunze kubuntu",
      footer_whatsapp: 'https://wa.me/250794488831',
      footer_youtube: '',
      footer_instagram: '',
      footer_tiktok: '',
      finance_mode: true,
    };
    if (!isAppwriteConfigured()) return defaults;
    try {
      const { tablesDB } = createAdminClients();
      const row = await tablesDB.getRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.PLATFORM_SETTINGS,
        rowId: 'global',
      });
      return {
        site_name: String(row.site_name || defaults.site_name),
        support_email: String(row.support_email || defaults.support_email),
        momo_business_name: String(row.momo_business_name || defaults.momo_business_name),
        momo_merchant_code: String(row.momo_merchant_code || defaults.momo_merchant_code),
        momo_support_phone: String(row.momo_support_phone || defaults.momo_support_phone),
        footer_quote: String(row.footer_quote || defaults.footer_quote),
        footer_whatsapp: String(row.footer_whatsapp || defaults.footer_whatsapp),
        footer_youtube: String(row.footer_youtube || ''),
        footer_instagram: String(row.footer_instagram || ''),
        footer_tiktok: String(row.footer_tiktok || ''),
        finance_mode: row.finance_mode !== false,
      };
    } catch {
      return defaults;
    }
  }

  function hasActiveVip(profile: UserProfileDoc | null): boolean {
    if (!profile) return false;
    if (profile.role === 'admin') return true;
    if (!profile.vip_expires_at) return false;
    const ts = new Date(profile.vip_expires_at).getTime();
    return Number.isFinite(ts) && ts > Date.now();
  }

  app.get('/api/cinema/settings', async (_req, res) => {
    const settings = await getPublicSiteSettings();
    res.json({ settings });
  });

  app.get('/api/notifications', requireAuth, async (req: AuthedRequest, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    try {
      const notifs = await tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.NOTIFICATIONS,
        queries: [Query.equal('user_id', req.userProfile!.user_id), Query.orderDesc('$createdAt'), Query.limit(20)],
      });
      res.json({ notifications: notifs.rows });
    } catch {
      res.json({ notifications: [] });
    }
  });

  app.get('/api/cinema/home', async (_req, res) => {
    const settings = await getPublicSiteSettings();
    if (!isAppwriteConfigured()) {
      res.json({
        items: [],
        sections: DEFAULT_CATALOG_TAXONOMIES.filter((t) => t.type === 'section'),
        taxonomies: DEFAULT_CATALOG_TAXONOMIES,
        settings,
      });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    try {
      const [videosRes, taxRes] = await Promise.all([
        tablesDB.listRows<VideoDoc>({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIDEOS,
          queries: [
            Query.equal('status', 'ready'),
            Query.equal('visibility', 'public'),
            Query.orderDesc('$createdAt'),
            Query.limit(100),
          ],
        }),
        tablesDB
          .listRows({
            databaseId: cfg.databaseId,
            tableId: COLLECTIONS.CATALOG_ITEMS,
            queries: [Query.orderAsc('sort_order'), Query.limit(100)],
          })
          .catch(() => ({ rows: [] })),
      ]);

      const taxonomies = taxRes.rows.length > 0 ? taxRes.rows : DEFAULT_CATALOG_TAXONOMIES;
      const sections = taxonomies.filter((t) => t.type === 'section');

      res.json({
        items: videosRes.rows,
        sections,
        taxonomies,
        settings,
      });
    } catch {
      res.json({
        items: [],
        sections: DEFAULT_CATALOG_TAXONOMIES.filter((t) => t.type === 'section'),
        taxonomies: DEFAULT_CATALOG_TAXONOMIES,
        settings,
      });
    }
  });

  app.get('/api/cinema/catalog', async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const type = String(req.query.type || '').trim().toLowerCase();
    const category = String(req.query.category || '').trim().toLowerCase();
    const country = String(req.query.country || '').trim().toLowerCase();
    const translator = String(req.query.translator || '').trim().toLowerCase();
    const section = String(req.query.section || '').trim().toLowerCase();

    if (!isAppwriteConfigured()) {
      res.json({ items: [], taxonomies: DEFAULT_CATALOG_TAXONOMIES });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    try {
      const [videosRes, taxRes] = await Promise.all([
        tablesDB.listRows<VideoDoc>({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIDEOS,
          queries: [
            Query.equal('status', 'ready'),
            Query.equal('visibility', 'public'),
            Query.orderDesc('$createdAt'),
            Query.limit(100),
          ],
        }),
        tablesDB
          .listRows({
            databaseId: cfg.databaseId,
            tableId: COLLECTIONS.CATALOG_ITEMS,
            queries: [Query.orderAsc('sort_order'), Query.limit(100)],
          })
          .catch(() => ({ rows: [] })),
      ]);

      const filtered = videosRes.rows.filter((item) => {
        if (type && type !== 'all' && (item.content_type || 'movie').toLowerCase() !== type) return false;
        if (category && category !== 'all' && (item.category || '').toLowerCase() !== category) return false;
        if (country && country !== 'all' && (item.country || '').toLowerCase() !== country) return false;
        if (translator && translator !== 'all' && (item.translator || '').toLowerCase() !== translator) return false;
        if (section && section !== 'all' && (item.home_section || '').toLowerCase() !== section) return false;
        if (q) {
          const hay = `${item.title} ${item.description || ''} ${item.translator || ''} ${item.category || ''} ${item.country || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      res.json({
        items: filtered,
        taxonomies: taxRes.rows.length > 0 ? taxRes.rows : DEFAULT_CATALOG_TAXONOMIES,
      });
    } catch {
      res.json({ items: [], taxonomies: DEFAULT_CATALOG_TAXONOMIES });
    }
  });

  app.get('/api/cinema/items/:id', async (req: AuthedRequest, res) => {
    const itemId = req.params.id;
    if (!isValidId(itemId) || !isAppwriteConfigured()) {
      res.status(400).json({ error: 'Invalid item ID.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();

    let item: VideoDoc;
    try {
      item = await tablesDB.getRow<VideoDoc>({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIDEOS,
        rowId: itemId,
      });
    } catch {
      res.status(404).json({ error: 'Filime cyangwa Series ntiyabonetse.' });
      return;
    }

    if (item.status === 'removed') {
      res.status(404).json({ error: 'Iyi filime ntiboneka.' });
      return;
    }

    const viewer = await optionalAuth(req);
    const isOwnerOrAdmin = Boolean(viewer && (viewer.user_id === item.user_id || viewer.role === 'admin'));
    if (item.visibility === 'private' && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Iyi video ifungishijwe ibanga.' });
      return;
    }

    const vipRequired = Boolean(item.is_vip);
    const viewerHasAccess = !vipRequired || isOwnerOrAdmin || hasActiveVip(viewer);

    let episodes: Array<Record<string, unknown>> = [];
    try {
      const epRes = await tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.EPISODES,
        queries: [Query.equal('series_id', item.$id), Query.orderAsc('season_number'), Query.orderAsc('episode_number'), Query.limit(100)],
      });
      episodes = epRes.rows.map((ep) => {
        const epVip = Boolean(ep.is_vip) || vipRequired;
        const epUnlocked = !epVip || isOwnerOrAdmin || hasActiveVip(viewer);
        let streamUrl = '';
        if (epUnlocked) {
          if (ep.file_id && isValidId(String(ep.file_id))) {
            const token = signVideoAccessToken({
              videoId: item.$id,
              fileId: String(ep.file_id),
              viewerId: viewer?.user_id || 'guest',
            });
            streamUrl = `/api/videos/${item.$id}/stream?vt=${encodeURIComponent(token)}`;
          } else if (ep.video_url) {
            streamUrl = String(ep.video_url);
          }
        }
        return {
          ...ep,
          locked: !epUnlocked,
          streamUrl,
        };
      });
    } catch {
      episodes = [];
    }

    let primaryStreamUrl = '';
    if (viewerHasAccess) {
      if (item.file_id && item.file_id !== 'external' && isValidId(String(item.file_id))) {
        const token = signVideoAccessToken({
          videoId: item.$id,
          fileId: String(item.file_id),
          viewerId: viewer?.user_id || 'guest',
        });
        primaryStreamUrl = `/api/videos/${item.$id}/stream?vt=${encodeURIComponent(token)}`;
      } else if (item.video_url) {
        primaryStreamUrl = String(item.video_url);
      }
    }

    let inWatchlist = false;
    if (viewer) {
      try {
        const wl = await tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.WATCHLIST,
          queries: [Query.equal('user_id', viewer.user_id), Query.equal('video_id', item.$id), Query.limit(1)],
        });
        inWatchlist = wl.total > 0;
      } catch {
        inWatchlist = false;
      }
    }

    res.json({
      item,
      episodes,
      locked: !viewerHasAccess,
      streamUrl: primaryStreamUrl,
      inWatchlist,
    });
  });

  app.get('/api/watchlist', requireAuth, async (req: AuthedRequest, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    try {
      const wl = await tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.WATCHLIST,
        queries: [Query.equal('user_id', req.userProfile!.user_id), Query.orderDesc('$createdAt'), Query.limit(100)],
      });
      const items: VideoDoc[] = [];
      for (const row of wl.rows) {
        try {
          const vid = await tablesDB.getRow<VideoDoc>({
            databaseId: cfg.databaseId,
            tableId: COLLECTIONS.VIDEOS,
            rowId: String(row.video_id),
          });
          if (vid.status !== 'removed') items.push(vid);
        } catch {
          // ignore removed
        }
      }
      res.json({ items });
    } catch {
      res.json({ items: [] });
    }
  });

  app.post('/api/watchlist/toggle', requireAuth, async (req: AuthedRequest, res) => {
    const videoId = String(req.body?.videoId || '');
    if (!isValidId(videoId)) {
      res.status(400).json({ error: 'Invalid video ID.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const userId = req.userProfile!.user_id;

    const existing = await tablesDB.listRows({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.WATCHLIST,
      queries: [Query.equal('user_id', userId), Query.equal('video_id', videoId), Query.limit(1)],
    });

    if (existing.rows.length > 0) {
      await tablesDB.deleteRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.WATCHLIST,
        rowId: existing.rows[0].$id,
      });
      res.json({ inWatchlist: false });
      return;
    }

    const wlId = `wl_${ID.unique()}`;
    await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.WATCHLIST,
      rowId: wlId,
      data: {
        watchlist_id: wlId,
        user_id: userId,
        video_id: videoId,
        created_at: new Date().toISOString(),
      },
    });
    res.json({ inWatchlist: true });
  });

  app.get('/api/vip/plans', async (_req, res) => {
    if (!isAppwriteConfigured()) {
      res.json({ plans: DEFAULT_VIP_PLANS });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    try {
      const list = await tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIP_PLANS,
        queries: [Query.equal('is_active', true), Query.orderAsc('sort_order'), Query.limit(25)],
      });
      res.json({ plans: list.rows.length > 0 ? list.rows : DEFAULT_VIP_PLANS });
    } catch {
      res.json({ plans: DEFAULT_VIP_PLANS });
    }
  });

  app.post('/api/vip/subscribe', requireAuth, async (req: AuthedRequest, res) => {
    const planId = String(req.body?.planId || '');
    if (!isValidId(planId)) {
      res.status(400).json({ error: 'Hitamo VIP plan yemewe.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();

    let plan: { plan_id: string; name: string; duration_days: number; price_rwf: number } | null = null;
    try {
      plan = await tablesDB.getRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIP_PLANS,
        rowId: planId,
      }) as unknown as { plan_id: string; name: string; duration_days: number; price_rwf: number };
    } catch {
      plan = DEFAULT_VIP_PLANS.find((p) => p.plan_id === planId) || null;
    }

    if (!plan) {
      res.status(404).json({ error: 'VIP plan ntiyabonetse.' });
      return;
    }

    const currentBalance = Number(req.userProfile!.wallet_balance || 0);
    const price = Number(plan.price_rwf || 0);
    if (currentBalance < price) {
      res.status(400).json({
        error: `Amafaranga ari kuri Wallet (${currentBalance.toLocaleString('en-US')} RWF) ntahagije. Ongeramo amafaranga kuri Wallet yawe mbere yo kugura ${plan.name}.`,
      });
      return;
    }

    const baseDate = hasActiveVip(req.userProfile!) ? new Date(req.userProfile!.vip_expires_at!) : new Date();
    baseDate.setDate(baseDate.getDate() + Number(plan.duration_days || 30));
    const newExpiry = baseDate.toISOString();
    const newBalance = currentBalance - price;

    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.USERS,
      rowId: req.userProfile!.$id,
      data: {
        wallet_balance: newBalance,
        vip_expires_at: newExpiry,
        vip_plan_name: plan.name,
      },
    });

    const payId = `pay_${ID.unique()}`;
    const now = new Date().toISOString();
    await Promise.all([
      tablesDB.createRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.PAYMENTS,
        rowId: payId,
        data: {
          payment_id: payId,
          user_id: req.userProfile!.user_id,
          user_email: req.userProfile!.email,
          plan_id: plan.plan_id,
          plan_name: plan.name,
          billing_cycle: 'monthly',
          provider: 'wallet',
          provider_ref: `VIP-${Date.now()}`,
          amount: price,
          currency: 'RWF',
          status: 'completed',
          created_at: now,
          verified_at: now,
        },
      }).catch(() => {}),
      tablesDB.createRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.NOTIFICATIONS,
        rowId: ID.unique(),
        data: {
          notification_id: ID.unique(),
          user_id: req.userProfile!.user_id,
          title: `VIP Plan: ${plan.name} yatangiye`,
          message: `Ubusabe bwawe bwa ${plan.name} bwemejwe (${price.toLocaleString('en-US')} RWF).`,
          type: 'success',
          is_read: false,
          created_at: now,
        },
      }).catch(() => {}),
    ]);

    res.json({ profile: updated, vip_expires_at: newExpiry });
  });

  app.get('/api/wallet', requireAuth, async (req: AuthedRequest, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const settings = await getPublicSiteSettings();
    try {
      const deposits = await tablesDB.listRows({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.MOMO_DEPOSITS,
        queries: [Query.equal('user_id', req.userProfile!.user_id), Query.orderDesc('$createdAt'), Query.limit(50)],
      });
      res.json({
        balance: Number(req.userProfile!.wallet_balance || 0),
        receiverCode: req.userProfile!.receiver_code || '627788',
        affiliateBalance: Number(req.userProfile!.affiliate_balance || 0),
        affiliateCode: req.userProfile!.affiliate_code || '',
        deposits: deposits.rows,
        settings,
      });
    } catch {
      res.json({
        balance: Number(req.userProfile!.wallet_balance || 0),
        receiverCode: req.userProfile!.receiver_code || '627788',
        affiliateBalance: Number(req.userProfile!.affiliate_balance || 0),
        affiliateCode: req.userProfile!.affiliate_code || '',
        deposits: [],
        settings,
      });
    }
  });

  app.post('/api/wallet/deposit', requireAuth, async (req: AuthedRequest, res) => {
    const senderName = sanitizeText(req.body?.senderName, 120);
    const senderPhone = sanitizeText(req.body?.senderPhone, 32);
    const provider = req.body?.provider === 'airtel_money' ? 'airtel_money' : 'mtn_momo';
    const amount = Math.round(Number(req.body?.amount || 0));
    const screenshotFileId = isValidId(req.body?.screenshotFileId) ? String(req.body.screenshotFileId) : '';

    if (!senderName || !senderPhone || !Number.isFinite(amount) || amount < 100) {
      res.status(400).json({ error: 'Andika amazina, numero ya telefone, n’umubare w’amafaranga (guhera kuri 100 RWF).' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const depositId = `dep_${ID.unique()}`;
    const now = new Date().toISOString();

    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.MOMO_DEPOSITS,
      rowId: depositId,
      data: {
        deposit_id: depositId,
        user_id: req.userProfile!.user_id,
        user_email: req.userProfile!.email,
        sender_name: senderName,
        sender_phone: senderPhone,
        provider,
        amount_rwf: amount,
        screenshot_file_id: screenshotFileId,
        status: 'pending',
        admin_note: '',
        created_at: now,
        reviewed_at: '',
      },
    });

    res.status(201).json({ deposit: doc });
  });

  app.post('/api/affiliate/payout', requireAuth, async (req: AuthedRequest, res) => {
    const phone = sanitizeText(req.body?.phone, 32);
    const amount = Math.round(Number(req.body?.amount || 0));
    const avail = Number(req.userProfile!.affiliate_balance || 0);
    if (!phone || amount < 500 || amount > avail) {
      res.status(400).json({ error: 'Umubare w’amafaranga ntuhuye n’ayo ufite kuri Affiliate.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const payoutId = `pay_${ID.unique()}`;
    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.PAYOUT_REQUESTS,
      rowId: payoutId,
      data: {
        payout_id: payoutId,
        user_id: req.userProfile!.user_id,
        user_email: req.userProfile!.email,
        phone,
        amount_rwf: amount,
        status: 'pending',
        created_at: new Date().toISOString(),
      },
    });
    res.status(201).json({ payout: doc });
  });

  // --------------------------------------------------------------------------
  // Admin Cinema Management Routes
  // --------------------------------------------------------------------------
  app.get('/api/admin/cinema', requireAdmin, async (_req, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const [
      usersRes,
      videosRes,
      episodesRes,
      depositsRes,
      payoutsRes,
      supportRes,
      taxRes,
      vipPlansRes,
      logsRes,
      settings,
    ] = await Promise.all([
      tablesDB.listRows<UserProfileDoc>({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.USERS,
        queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
      }),
      tablesDB.listRows<VideoDoc>({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.VIDEOS,
        queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
      }),
      tablesDB
        .listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.EPISODES,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        })
        .catch(() => ({ rows: [], total: 0 })),
      tablesDB
        .listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.MOMO_DEPOSITS,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        })
        .catch(() => ({ rows: [], total: 0 })),
      tablesDB
        .listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.PAYOUT_REQUESTS,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        })
        .catch(() => ({ rows: [], total: 0 })),
      tablesDB
        .listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.SUPPORT_MESSAGES,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        })
        .catch(() => ({ rows: [], total: 0 })),
      tablesDB
        .listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.CATALOG_ITEMS,
          queries: [Query.orderAsc('sort_order'), Query.limit(100)],
        })
        .catch(() => ({ rows: [], total: 0 })),
      tablesDB
        .listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIP_PLANS,
          queries: [Query.orderAsc('sort_order'), Query.limit(50)],
        })
        .catch(() => ({ rows: [], total: 0 })),
      tablesDB
        .listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.ADMIN_LOGS,
          queries: [Query.orderDesc('$createdAt'), Query.limit(50)],
        })
        .catch(() => ({ rows: [], total: 0 })),
      getPublicSiteSettings(),
    ]);

    const approvedDeposits = depositsRes.rows.filter((d) => d.status === 'approved');
    const pendingDeposits = depositsRes.rows.filter((d) => d.status === 'pending');
    const totalRevenueRwf = approvedDeposits.reduce((sum, d) => sum + Number(d.amount_rwf || 0), 0);
    const walletLiabilitiesRwf = usersRes.rows.reduce((sum, u) => sum + Number(u.wallet_balance || 0), 0);
    const affiliateBalancesRwf = usersRes.rows.reduce((sum, u) => sum + Number(u.affiliate_balance || 0), 0);
    const movies = videosRes.rows.filter((v) => (v.content_type || 'movie') === 'movie');
    const series = videosRes.rows.filter((v) => v.content_type === 'series');
    const activeUsers = usersRes.rows.filter((u) => u.status === 'active').length;

    const topWalletHolders = [...usersRes.rows]
      .sort((a, b) => Number(b.wallet_balance || 0) - Number(a.wallet_balance || 0))
      .slice(0, 10);

    res.json({
      metrics: {
        momoDepositsCount: depositsRes.total,
        pendingMomoCount: pendingDeposits.length,
        payoutRequestsCount: payoutsRes.total,
        supportMessagesCount: supportRes.total,
        totalRevenueRwf,
        walletLiabilitiesRwf,
        affiliateBalancesRwf,
        totalMovies: movies.length,
        totalSeries: series.length,
        activeUsers,
        onlineCount: activeUsers > 0 ? 1 : 0,
      },
      users: usersRes.rows,
      recentSignups: usersRes.rows.slice(0, 10),
      topWalletHolders,
      deposits: depositsRes.rows,
      payouts: payoutsRes.rows,
      supportMessages: supportRes.rows,
      movies,
      series,
      episodes: episodesRes.rows,
      taxonomies: taxRes.rows.length > 0 ? taxRes.rows : DEFAULT_CATALOG_TAXONOMIES,
      vipPlans: vipPlansRes.rows.length > 0 ? vipPlansRes.rows : DEFAULT_VIP_PLANS,
      logs: logsRes.rows,
      settings,
    });
  });

  app.post('/api/admin/cinema/items', requireAdmin, async (req: AuthedRequest, res) => {
    const body = req.body || {};
    const title = sanitizeText(body.title, 200);
    if (!title) {
      res.status(400).json({ error: 'Izina rya filime cyangwa series rirakenewe.' });
      return;
    }
    const contentType = body.content_type === 'series' ? 'series' : 'movie';
    const fileId = isValidId(body.file_id) ? String(body.file_id) : 'external';
    const videoUrl = sanitizeText(body.video_url, 1000);
    const thumbnailId = isValidId(body.thumbnail_id) ? String(body.thumbnail_id) : '';
    const posterUrl = sanitizeText(body.poster_url, 1000);

    if (fileId === 'external' && !videoUrl && contentType === 'movie') {
      res.status(400).json({ error: 'Shyiramo Video File cyangwa External Video URL.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const videoId = `vid_${ID.unique()}`;
    const now = new Date().toISOString();

    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIDEOS,
      rowId: videoId,
      data: {
        video_id: videoId,
        user_id: req.userProfile!.user_id,
        owner_name: req.userProfile!.name,
        title,
        description: sanitizeText(body.description, 5000),
        file_id: fileId,
        video_url: videoUrl,
        poster_url: posterUrl,
        content_type: contentType,
        category: sanitizeText(body.category, 128),
        country: sanitizeText(body.country, 128),
        translator: sanitizeText(body.translator, 128),
        release_year: Number(body.release_year || 2026),
        is_vip: Boolean(body.is_vip),
        home_section: sanitizeText(body.home_section, 128),
        quality_variants: '[]',
        thumbnail_id: thumbnailId,
        folder_id: '',
        mime_type: sanitizeText(body.mime_type || 'video/mp4', 128),
        file_size: Math.max(0, Math.round(Number(body.file_size || 0))),
        duration: Math.max(0, Math.round(Number(body.duration || 0))),
        visibility: ['public', 'unlisted', 'private'].includes(body.visibility) ? body.visibility : 'public',
        sharing_disabled: false,
        share_token: crypto.randomBytes(16).toString('hex'),
        views_count: 0,
        status: 'ready',
        created_at: now,
        updated_at: now,
      },
    });

    res.status(201).json({ item: doc });
  });

  app.patch('/api/admin/cinema/items/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const itemId = req.params.id;
    if (!isValidId(itemId)) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const b = req.body || {};
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof b.title === 'string' && b.title.trim()) patch.title = sanitizeText(b.title, 200);
    if (typeof b.description === 'string') patch.description = sanitizeText(b.description, 5000);
    if (typeof b.category === 'string') patch.category = sanitizeText(b.category, 128);
    if (typeof b.country === 'string') patch.country = sanitizeText(b.country, 128);
    if (typeof b.translator === 'string') patch.translator = sanitizeText(b.translator, 128);
    if (typeof b.home_section === 'string') patch.home_section = sanitizeText(b.home_section, 128);
    if (typeof b.video_url === 'string') patch.video_url = sanitizeText(b.video_url, 1000);
    if (typeof b.poster_url === 'string') patch.poster_url = sanitizeText(b.poster_url, 1000);
    if (typeof b.is_vip === 'boolean') patch.is_vip = b.is_vip;
    if (typeof b.release_year === 'number') patch.release_year = Math.round(b.release_year);

    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIDEOS,
      rowId: itemId,
      data: patch,
    });
    res.json({ item: updated });
  });

  app.post('/api/admin/cinema/episodes', requireAdmin, async (req: AuthedRequest, res) => {
    const b = req.body || {};
    const seriesId = String(b.series_id || '');
    const title = sanitizeText(b.title, 200);
    if (!isValidId(seriesId) || !title) {
      res.status(400).json({ error: 'Hitamo Series kandi wandike izina rya Episode.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const epId = `ep_${ID.unique()}`;
    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.EPISODES,
      rowId: epId,
      data: {
        episode_id: epId,
        series_id: seriesId,
        season_number: Math.max(1, Math.round(Number(b.season_number || 1))),
        episode_number: Math.max(1, Math.round(Number(b.episode_number || 1))),
        title,
        description: sanitizeText(b.description, 2000),
        file_id: isValidId(b.file_id) ? String(b.file_id) : '',
        video_url: sanitizeText(b.video_url, 1000),
        duration: Math.max(0, Math.round(Number(b.duration || 0))),
        is_vip: Boolean(b.is_vip),
        created_at: new Date().toISOString(),
      },
    });
    res.status(201).json({ episode: doc });
  });

  app.delete('/api/admin/cinema/episodes/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const epId = req.params.id;
    if (!isValidId(epId)) {
      res.status(400).json({ error: 'Invalid episode ID.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    await tablesDB.deleteRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.EPISODES,
      rowId: epId,
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/cinema/taxonomies', requireAdmin, async (req: AuthedRequest, res) => {
    const type = ['category', 'country', 'translator', 'section'].includes(req.body?.type)
      ? req.body.type
      : 'category';
    const name = sanitizeText(req.body?.name, 128);
    if (!name) {
      res.status(400).json({ error: 'Izina rirakenewe.' });
      return;
    }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
    const itemId = `tax_${ID.unique()}`;
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.CATALOG_ITEMS,
      rowId: itemId,
      data: {
        item_id: itemId,
        type,
        name,
        slug,
        sort_order: Math.round(Number(req.body?.sort_order || 10)),
        created_at: new Date().toISOString(),
      },
    });
    res.status(201).json({ item: doc });
  });

  app.delete('/api/admin/cinema/taxonomies/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid ID.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    await tablesDB.deleteRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.CATALOG_ITEMS,
      rowId: id,
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/cinema/deposits/:id/review', requireAdmin, async (req: AuthedRequest, res) => {
    const depId = req.params.id;
    const action = req.body?.action === 'approve' ? 'approve' : 'reject';
    const note = sanitizeText(req.body?.note, 500);
    if (!isValidId(depId)) {
      res.status(400).json({ error: 'Invalid deposit ID.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const dep = await tablesDB.getRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.MOMO_DEPOSITS,
      rowId: depId,
    });

    if (dep.status !== 'pending') {
      res.status(400).json({ error: 'Iri depo ryamaze gusuzumwa.' });
      return;
    }

    const now = new Date().toISOString();
    const newStatus = action === 'approve' ? 'approved' : 'rejected';
    const updatedDep = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.MOMO_DEPOSITS,
      rowId: depId,
      data: { status: newStatus, admin_note: note, reviewed_at: now },
    });

    if (action === 'approve') {
      const user = await tablesDB.getRow<UserProfileDoc>({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.USERS,
        rowId: String(dep.user_id),
      });
      const added = Number(dep.amount_rwf || 0);
      await tablesDB.updateRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.USERS,
        rowId: user.$id,
        data: { wallet_balance: Number(user.wallet_balance || 0) + added },
      });

      await tablesDB.createRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.NOTIFICATIONS,
        rowId: ID.unique(),
        data: {
          notification_id: ID.unique(),
          user_id: user.user_id,
          title: 'Depo yemejwe!',
          message: `Amafaranga ${added.toLocaleString('en-US')} RWF yashyizwe kuri Wallet yawe.`,
          type: 'success',
          is_read: false,
          created_at: now,
        },
      }).catch(() => {});
    } else {
      await tablesDB.createRow({
        databaseId: cfg.databaseId,
        tableId: COLLECTIONS.NOTIFICATIONS,
        rowId: ID.unique(),
        data: {
          notification_id: ID.unique(),
          user_id: String(dep.user_id),
          title: 'Depo ntiyemejwe',
          message: note || 'Ubusabe bwawe bwa depo bwasubijwe inyuma.',
          type: 'warning',
          is_read: false,
          created_at: now,
        },
      }).catch(() => {});
    }

    await writeAdminLog({
      actorId: req.userProfile!.user_id,
      actorEmail: req.userProfile!.email,
      action: `MOMO_DEPOSIT_${newStatus.toUpperCase()}`,
      targetType: 'momo_deposit',
      targetId: depId,
      details: `${dep.amount_rwf} RWF for ${dep.sender_name}`,
    });

    res.json({ deposit: updatedDep });
  });

  app.post('/api/admin/cinema/payouts/:id/review', requireAdmin, async (req: AuthedRequest, res) => {
    const payoutId = req.params.id;
    const status = req.body?.status === 'paid' ? 'paid' : 'rejected';
    if (!isValidId(payoutId)) {
      res.status(400).json({ error: 'Invalid payout ID.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.PAYOUT_REQUESTS,
      rowId: payoutId,
      data: { status },
    });
    res.json({ payout: updated });
  });

  app.post('/api/admin/cinema/vip-plans', requireAdmin, async (req: AuthedRequest, res) => {
    const b = req.body || {};
    const name = sanitizeText(b.name, 64);
    const price = Math.round(Number(b.price_rwf || 0));
    const days = Math.max(1, Math.round(Number(b.duration_days || 30)));
    if (!name || price <= 0) {
      res.status(400).json({ error: 'Izina n’igiciro cya VIP plan birakenewe.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const planId = `vip_${ID.unique()}`;
    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIP_PLANS,
      rowId: planId,
      data: {
        plan_id: planId,
        name,
        tagline: sanitizeText(b.tagline, 200),
        duration_days: days,
        price_rwf: price,
        features: typeof b.features === 'string' ? b.features : JSON.stringify(Array.isArray(b.features) ? b.features : []),
        is_active: b.is_active !== false,
        sort_order: Math.round(Number(b.sort_order || 10)),
      },
    });
    res.status(201).json({ plan: doc });
  });

  app.patch('/api/admin/cinema/vip-plans/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const planId = req.params.id;
    if (!isValidId(planId)) {
      res.status(400).json({ error: 'Invalid VIP plan ID.' });
      return;
    }
    const b = req.body || {};
    const patch: Record<string, unknown> = {};
    if (typeof b.name === 'string') patch.name = sanitizeText(b.name, 64);
    if (typeof b.tagline === 'string') patch.tagline = sanitizeText(b.tagline, 200);
    if (typeof b.duration_days === 'number') patch.duration_days = Math.max(1, Math.round(b.duration_days));
    if (typeof b.price_rwf === 'number') patch.price_rwf = Math.max(0, Math.round(b.price_rwf));
    if (typeof b.is_active === 'boolean') patch.is_active = b.is_active;
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIP_PLANS,
      rowId: planId,
      data: patch,
    });
    res.json({ plan: updated });
  });

  app.delete('/api/admin/cinema/vip-plans/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const planId = req.params.id;
    if (!isValidId(planId)) {
      res.status(400).json({ error: 'Invalid VIP plan ID.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    await tablesDB.deleteRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.VIP_PLANS,
      rowId: planId,
    });
    res.json({ ok: true });
  });

  app.patch('/api/admin/cinema/users/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const targetId = req.params.id;
    if (!isValidId(targetId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    const b = req.body || {};
    const patch: Record<string, unknown> = {};
    if (['active', 'suspended'].includes(b.status)) patch.status = b.status;
    if (['user', 'admin'].includes(b.role)) patch.role = b.role;
    if (typeof b.wallet_balance === 'number') patch.wallet_balance = Math.max(0, Math.round(b.wallet_balance));
    if (typeof b.vip_expires_at === 'string') patch.vip_expires_at = b.vip_expires_at;
    if (typeof b.vip_plan_name === 'string') patch.vip_plan_name = sanitizeText(b.vip_plan_name, 64);

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.USERS,
      rowId: targetId,
      data: patch,
    });
    res.json({ user: updated });
  });

  app.patch('/api/admin/cinema/support/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const id = req.params.id;
    if (!isValidId(id)) {
      res.status(400).json({ error: 'Invalid message ID.' });
      return;
    }
    const status = req.body?.status === 'resolved' ? 'resolved' : 'open';
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.SUPPORT_MESSAGES,
      rowId: id,
      data: { status },
    });
    res.json({ message: updated });
  });

  app.patch('/api/admin/cinema/settings', requireAdmin, async (req: AuthedRequest, res) => {
    const b = req.body || {};
    const patch: Record<string, unknown> = {};
    if (typeof b.site_name === 'string') patch.site_name = sanitizeText(b.site_name, 64);
    if (typeof b.support_email === 'string') patch.support_email = sanitizeText(b.support_email, 255);
    if (typeof b.momo_business_name === 'string') patch.momo_business_name = sanitizeText(b.momo_business_name, 128);
    if (typeof b.momo_merchant_code === 'string') patch.momo_merchant_code = sanitizeText(b.momo_merchant_code, 64);
    if (typeof b.momo_support_phone === 'string') patch.momo_support_phone = sanitizeText(b.momo_support_phone, 64);
    if (typeof b.finance_mode === 'boolean') patch.finance_mode = b.finance_mode;
    if (typeof b.footer_quote === 'string') patch.footer_quote = sanitizeText(b.footer_quote, 500);
    if (typeof b.footer_whatsapp === 'string') patch.footer_whatsapp = sanitizeText(b.footer_whatsapp, 255);
    if (typeof b.footer_youtube === 'string') patch.footer_youtube = sanitizeText(b.footer_youtube, 255);
    if (typeof b.footer_instagram === 'string') patch.footer_instagram = sanitizeText(b.footer_instagram, 255);
    if (typeof b.footer_tiktok === 'string') patch.footer_tiktok = sanitizeText(b.footer_tiktok, 255);
    if (typeof b.allow_registrations === 'boolean') patch.allow_registrations = b.allow_registrations;
    if (typeof b.maintenance_mode === 'boolean') patch.maintenance_mode = b.maintenance_mode;

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.PLATFORM_SETTINGS,
      rowId: 'global',
      data: patch,
    });
    res.json({ settings: updated });
  });

  // --------------------------------------------------------------------------
  // Protected Admin Routes
  // --------------------------------------------------------------------------
  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();

    const [usersRes, videosRes, paymentsRes, subsRes, logsRes, plansRes, settingsRes] =
      await Promise.all([
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.USERS,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        }),
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.VIDEOS,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        }),
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.PAYMENTS,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        }),
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.SUBSCRIPTIONS,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        }),
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.ADMIN_LOGS,
          queries: [Query.orderDesc('$createdAt'), Query.limit(100)],
        }),
        tablesDB.listRows({
          databaseId: cfg.databaseId,
          tableId: COLLECTIONS.STORAGE_PLANS,
          queries: [Query.orderAsc('sort_order'), Query.limit(50)],
        }),
        tablesDB
          .getRow({
            databaseId: cfg.databaseId,
            tableId: COLLECTIONS.PLATFORM_SETTINGS,
            rowId: 'global',
          })
          .catch(() => null),
      ]);

    const totalStorageConsumed = usersRes.rows.reduce(
      (sum, u) => sum + Number(u.storage_used || 0),
      0
    );
    const totalPlatformViews = videosRes.rows.reduce(
      (sum, v) => sum + Number(v.views_count || 0),
      0
    );
    const totalRevenue = paymentsRes.rows
      .filter((p) => p.status === 'completed')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    res.json({
      totals: {
        users: usersRes.total,
        videos: videosRes.total,
        storageConsumed: totalStorageConsumed,
        platformViews: totalPlatformViews,
        revenue: totalRevenue,
      },
      users: usersRes.rows,
      videos: videosRes.rows,
      payments: paymentsRes.rows,
      subscriptions: subsRes.rows,
      logs: logsRes.rows,
      plans: plansRes.rows,
      settings: settingsRes,
    });
  });

  app.patch('/api/admin/users/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const targetUserId = req.params.id;
    if (!isValidId(targetUserId)) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }

    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const patch: Record<string, unknown> = {};

    if (['active', 'suspended'].includes(req.body?.status)) {
      if (targetUserId === req.userProfile!.user_id && req.body.status === 'suspended') {
        res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
        return;
      }
      patch.status = req.body.status;
    }
    if (['user', 'admin'].includes(req.body?.role)) {
      if (targetUserId === req.userProfile!.user_id && req.body.role === 'user') {
        res.status(400).json({ error: 'You cannot demote your own administrator account.' });
        return;
      }
      patch.role = req.body.role;
    }
    if (typeof req.body?.storage_limit === 'number' && req.body.storage_limit > 0) {
      patch.storage_limit = Math.round(req.body.storage_limit);
    }

    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.USERS,
      rowId: targetUserId,
      data: patch,
    });
    await writeAdminLog({
      actorId: req.userProfile!.user_id,
      actorEmail: req.userProfile!.email,
      action: 'ADMIN_UPDATED_USER',
      targetType: 'user',
      targetId: targetUserId,
      details: JSON.stringify(patch),
    });
    res.json({ user: updated });
  });

  app.post('/api/admin/plans', requireAdmin, async (req: AuthedRequest, res) => {
    const { name, tagline, storage_bytes, price_monthly, price_yearly, currency, features, is_active, sort_order } =
      req.body || {};
    const cleanName = sanitizeText(name, 64);
    if (!cleanName || !Number(storage_bytes)) {
      res.status(400).json({ error: 'Plan name and storage bytes are required.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const planId = `plan_${ID.unique()}`;
    const doc = await tablesDB.createRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.STORAGE_PLANS,
      rowId: planId,
      data: {
        plan_id: planId,
        name: cleanName,
        tagline: sanitizeText(tagline, 160) || 'Custom storage plan',
        storage_bytes: Math.round(Number(storage_bytes)),
        price_monthly: Number(price_monthly || 0),
        price_yearly: Number(price_yearly || 0),
        currency: sanitizeText(currency || 'USD', 12).toUpperCase(),
        features: typeof features === 'string' ? features : JSON.stringify(Array.isArray(features) ? features : []),
        is_active: is_active !== false,
        sort_order: Number(sort_order || 99),
      },
    });

    await writeAdminLog({
      actorId: req.userProfile!.user_id,
      actorEmail: req.userProfile!.email,
      action: 'ADMIN_CREATED_PLAN',
      targetType: 'storage_plan',
      targetId: planId,
      details: `Created plan ${cleanName}`,
    });
    res.status(201).json({ plan: doc });
  });

  app.patch('/api/admin/plans/:id', requireAdmin, async (req: AuthedRequest, res) => {
    const planId = req.params.id;
    if (!isValidId(planId)) {
      res.status(400).json({ error: 'Invalid plan ID.' });
      return;
    }
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const patch: Record<string, unknown> = {};
    if (typeof req.body?.name === 'string') patch.name = sanitizeText(req.body.name, 64);
    if (typeof req.body?.tagline === 'string') patch.tagline = sanitizeText(req.body.tagline, 160);
    if (typeof req.body?.storage_bytes === 'number') patch.storage_bytes = Math.round(req.body.storage_bytes);
    if (typeof req.body?.price_monthly === 'number') patch.price_monthly = req.body.price_monthly;
    if (typeof req.body?.price_yearly === 'number') patch.price_yearly = req.body.price_yearly;
    if (typeof req.body?.is_active === 'boolean') patch.is_active = req.body.is_active;

    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.STORAGE_PLANS,
      rowId: planId,
      data: patch,
    });
    await writeAdminLog({
      actorId: req.userProfile!.user_id,
      actorEmail: req.userProfile!.email,
      action: 'ADMIN_UPDATED_PLAN',
      targetType: 'storage_plan',
      targetId: planId,
      details: JSON.stringify(patch),
    });
    res.json({ plan: updated });
  });

  app.patch('/api/admin/settings', requireAdmin, async (req: AuthedRequest, res) => {
    const cfg = getServerConfig();
    const { tablesDB } = createAdminClients();
    const patch: Record<string, unknown> = {};
    if (typeof req.body?.site_name === 'string') patch.site_name = sanitizeText(req.body.site_name, 64);
    if (typeof req.body?.max_upload_bytes === 'number') patch.max_upload_bytes = Math.round(req.body.max_upload_bytes);
    if (typeof req.body?.default_free_bytes === 'number') patch.default_free_bytes = Math.round(req.body.default_free_bytes);
    if (typeof req.body?.allow_registrations === 'boolean') patch.allow_registrations = req.body.allow_registrations;
    if (typeof req.body?.maintenance_mode === 'boolean') patch.maintenance_mode = req.body.maintenance_mode;
    if (typeof req.body?.support_email === 'string') patch.support_email = sanitizeText(req.body.support_email, 255);

    const updated = await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.PLATFORM_SETTINGS,
      rowId: 'global',
      data: patch,
    });
    await writeAdminLog({
      actorId: req.userProfile!.user_id,
      actorEmail: req.userProfile!.email,
      action: 'ADMIN_UPDATED_SETTINGS',
      targetType: 'platform_settings',
      targetId: 'global',
      details: JSON.stringify(patch),
    });
    res.json({ settings: updated });
  });

  // Vite Dev Middleware or Static Production Build
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`VIDORA server listening on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start VIDORA server:', err);
  process.exit(1);
});
