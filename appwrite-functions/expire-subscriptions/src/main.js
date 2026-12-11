import { Client, ID, Query, TablesDB } from 'node-appwrite';

/**
 * Appwrite Function: expire-subscriptions (CRON)
 * Expires elapsed storage subscriptions and resets users back to the Free tier (2 GB).
 */
export default async ({ req, res, log, error }) => {
  try {
    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(req.headers['x-appwrite-key'] || process.env.APPWRITE_API_KEY);

    const tablesDB = new TablesDB(client);
    const databaseId = process.env.APPWRITE_DATABASE_ID || 'vidora_db';
    const nowIso = new Date().toISOString();

    const expired = await tablesDB.listRows({
      databaseId,
      tableId: 'subscriptions',
      queries: [
        Query.equal('status', 'active'),
        Query.lessThan('expires_at', nowIso),
        Query.limit(100),
      ],
    });

    for (const sub of expired.rows) {
      await tablesDB.updateRow({
        databaseId,
        tableId: 'subscriptions',
        rowId: sub.$id,
        data: { status: 'expired' },
      });
      await tablesDB.updateRow({
        databaseId,
        tableId: 'users',
        rowId: sub.user_id,
        data: {
          plan_id: 'plan_free',
          plan_name: 'Free',
          storage_limit: 2147483648,
        },
      });
      const notifId = ID.unique();
      await tablesDB.createRow({
        databaseId,
        tableId: 'notifications',
        rowId: notifId,
        data: {
          notification_id: notifId,
          user_id: sub.user_id,
          title: 'Storage Subscription Expired',
          message: `Your ${sub.plan_name} plan expired. Renew anytime in Storage Billing to restore capacity.`,
          type: 'billing',
          is_read: false,
          created_at: nowIso,
        },
      });
    }

    log(`Processed ${expired.rows.length} expired subscriptions`);
    return res.json({ ok: true, expiredCount: expired.rows.length });
  } catch (err) {
    error(err.message);
    return res.json({ ok: false, error: err.message }, 500);
  }
};
