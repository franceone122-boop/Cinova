import { Client, Query, TablesDB } from 'node-appwrite';

/**
 * Appwrite Function: calculate-storage
 * Triggered on videos table or storage bucket events to recalculate user storage_used.
 */
export default async ({ req, res, log, error }) => {
  try {
    const payload = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const userId = payload.user_id;
    if (!userId) {
      return res.json({ ok: false, error: 'user_id missing in event payload' }, 400);
    }

    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(req.headers['x-appwrite-key'] || process.env.APPWRITE_API_KEY);

    const tablesDB = new TablesDB(client);
    const databaseId = process.env.APPWRITE_DATABASE_ID || 'vidora_db';

    let totalBytes = 0;
    let offset = 0;
    while (true) {
      const list = await tablesDB.listRows({
        databaseId,
        tableId: 'videos',
        queries: [
          Query.equal('user_id', userId),
          Query.notEqual('status', 'removed'),
          Query.limit(100),
          Query.offset(offset),
        ],
      });
      for (const doc of list.rows) {
        totalBytes += Number(doc.file_size || 0);
      }
      if (list.rows.length < 100) break;
      offset += 100;
    }

    await tablesDB.updateRow({
      databaseId,
      tableId: 'users',
      rowId: userId,
      data: { storage_used: totalBytes },
    });
    log(`Recalculated storage for ${userId}: ${totalBytes} bytes`);
    return res.json({ ok: true, userId, storageUsed: totalBytes });
  } catch (err) {
    error(err.message);
    return res.json({ ok: false, error: err.message }, 500);
  }
};
