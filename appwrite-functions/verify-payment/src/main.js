import { Client, ID, Query, TablesDB } from 'node-appwrite';

/**
 * Appwrite Function: verify-payment
 * Verifies Stripe / Flutterwave payment server-side and activates storage quota.
 */
export default async ({ req, res, log, error }) => {
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { paymentId, provider, providerRef } = body;

    if (!paymentId || !provider) {
      return res.json({ ok: false, error: 'Missing paymentId or provider.' }, 400);
    }

    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(req.headers['x-appwrite-key'] || process.env.APPWRITE_API_KEY);

    const tablesDB = new TablesDB(client);
    const databaseId = process.env.APPWRITE_DATABASE_ID || 'vidora_db';

    const payment = await tablesDB.getRow({ databaseId, tableId: 'payments', rowId: paymentId });
    if (payment.status === 'completed') {
      return res.json({ ok: true, status: 'completed' });
    }

    let verified = false;
    if (provider === 'stripe' && process.env.STRIPE_SECRET_KEY) {
      const resp = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(providerRef)}`, {
        headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      });
      const session = await resp.json();
      verified =
        resp.ok &&
        session.payment_status === 'paid' &&
        session.metadata?.payment_id === paymentId &&
        Number(session.amount_total) >= Math.round(Number(payment.amount) * 100);
    } else if (provider === 'flutterwave' && process.env.FLUTTERWAVE_SECRET_KEY) {
      const resp = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(providerRef)}/verify`, {
        headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}` },
      });
      const result = await resp.json();
      verified =
        resp.ok &&
        result.status === 'success' &&
        result.data?.status === 'successful' &&
        Number(result.data?.amount) >= Number(payment.amount);
    }

    if (!verified) {
      return res.json({ ok: false, status: 'pending' }, 202);
    }

    const plan = await tablesDB.getRow({ databaseId, tableId: 'storage_plans', rowId: payment.plan_id });
    const now = new Date();
    const expires = new Date(now);
    expires.setDate(expires.getDate() + (payment.billing_cycle === 'yearly' ? 365 : 30));

    await tablesDB.updateRow({
      databaseId,
      tableId: 'payments',
      rowId: paymentId,
      data: {
        status: 'completed',
        provider_ref: providerRef,
        verified_at: now.toISOString(),
      },
    });

    const activeSubs = await tablesDB.listRows({
      databaseId,
      tableId: 'subscriptions',
      queries: [Query.equal('user_id', payment.user_id), Query.equal('status', 'active')],
    });
    for (const sub of activeSubs.rows) {
      await tablesDB.updateRow({
        databaseId,
        tableId: 'subscriptions',
        rowId: sub.$id,
        data: { status: 'cancelled' },
      });
    }

    const subId = `sub_${ID.unique()}`;
    await tablesDB.createRow({
      databaseId,
      tableId: 'subscriptions',
      rowId: subId,
      data: {
        subscription_id: subId,
        user_id: payment.user_id,
        plan_id: plan.plan_id,
        plan_name: plan.name,
        storage_bytes: plan.storage_bytes,
        billing_cycle: payment.billing_cycle,
        status: 'active',
        provider,
        started_at: now.toISOString(),
        expires_at: expires.toISOString(),
      },
    });

    await tablesDB.updateRow({
      databaseId,
      tableId: 'users',
      rowId: payment.user_id,
      data: {
        plan_id: plan.plan_id,
        plan_name: plan.name,
        storage_limit: plan.storage_bytes,
      },
    });

    log(`Activated ${plan.name} for user ${payment.user_id}`);
    return res.json({ ok: true, status: 'completed', subscriptionId: subId });
  } catch (err) {
    error(err.message || 'Verification error');
    return res.json({ ok: false, error: err.message }, 500);
  }
};
