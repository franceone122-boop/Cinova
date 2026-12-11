import crypto from 'node:crypto';
import { ID, Query } from 'node-appwrite';
import { createAdminClients, writeAdminLog } from './appwrite.ts';
import { COLLECTIONS, getServerConfig } from './config.ts';

export type PaymentProvider = 'stripe' | 'flutterwave' | 'mobile_money';
export type BillingCycle = 'monthly' | 'yearly';

export interface InitiatedPaymentResult {
  paymentId: string;
  provider: PaymentProvider;
  checkoutUrl?: string;
  reference: string;
  requiresPolling?: boolean;
}

export async function initiatePayment(params: {
  userId: string;
  userEmail: string;
  userName: string;
  planId: string;
  billingCycle: BillingCycle;
  provider: PaymentProvider;
  phoneNumber?: string;
}): Promise<InitiatedPaymentResult> {
  const cfg = getServerConfig();
  const { tablesDB } = createAdminClients();

  const plan = await tablesDB.getRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.STORAGE_PLANS,
    rowId: params.planId,
  });

  if (!plan || plan.is_active === false) {
    throw new Error('Selected storage plan is not available.');
  }

  const amount = Number(
    params.billingCycle === 'yearly' ? plan.price_yearly : plan.price_monthly
  );
  const currency = String(plan.currency || 'USD').toUpperCase();

  if (amount <= 0) {
    throw new Error('Free tier does not require checkout.');
  }

  const paymentId = `pay_${ID.unique()}`;
  const now = new Date().toISOString();

  await tablesDB.createRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.PAYMENTS,
    rowId: paymentId,
    data: {
      payment_id: paymentId,
      user_id: params.userId,
      user_email: params.userEmail,
      plan_id: params.planId,
      plan_name: String(plan.name),
      billing_cycle: params.billingCycle,
      provider: params.provider,
      provider_ref: '',
      amount,
      currency,
      status: 'pending',
      failure_reason: '',
      created_at: now,
      verified_at: '',
    },
  });

  if (params.provider === 'stripe') {
    if (!cfg.stripeSecretKey) {
      await markPaymentFailed(paymentId, 'Stripe secret key is not configured on server.');
      throw new Error('Stripe is not configured on this server. Add STRIPE_SECRET_KEY in environment secrets.');
    }

    const body = new URLSearchParams();
    body.set('mode', 'payment');
    body.set('success_url', `${cfg.appUrl}/storage?payment_id=${paymentId}&provider=stripe&session_id={CHECKOUT_SESSION_ID}`);
    body.set('cancel_url', `${cfg.appUrl}/storage?cancelled=1`);
    body.set('customer_email', params.userEmail);
    body.set('line_items[0][price_data][currency]', currency.toLowerCase());
    body.set('line_items[0][price_data][unit_amount]', String(Math.round(amount * 100)));
    body.set('line_items[0][price_data][product_data][name]', `VIDORA ${plan.name} Storage (${params.billingCycle})`);
    body.set('line_items[0][quantity]', '1');
    body.set('metadata[payment_id]', paymentId);
    body.set('metadata[user_id]', params.userId);
    body.set('metadata[plan_id]', params.planId);

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.stripeSecretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    const data = (await resp.json()) as { id?: string; url?: string; error?: { message?: string } };
    if (!resp.ok || !data.id || !data.url) {
      const reason = data.error?.message || 'Failed to create Stripe Checkout session.';
      await markPaymentFailed(paymentId, reason);
      throw new Error(reason);
    }

    await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.PAYMENTS,
      rowId: paymentId,
      data: {
        provider_ref: data.id,
      },
    });

    return {
      paymentId,
      provider: 'stripe',
      checkoutUrl: data.url,
      reference: data.id,
    };
  }

  if (params.provider === 'flutterwave') {
    if (!cfg.flutterwaveSecretKey) {
      await markPaymentFailed(paymentId, 'Flutterwave secret key is not configured on server.');
      throw new Error('Flutterwave is not configured on this server. Add FLUTTERWAVE_SECRET_KEY in environment secrets.');
    }

    const txRef = `VIDORA-${paymentId}-${Date.now()}`;
    const resp = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.flutterwaveSecretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: txRef,
        amount,
        currency,
        redirect_url: `${cfg.appUrl}/storage?payment_id=${paymentId}&provider=flutterwave`,
        customer: {
          email: params.userEmail,
          name: params.userName,
        },
        customizations: {
          title: 'VIDORA Cloud Storage',
          description: `${plan.name} Plan (${params.billingCycle})`,
        },
        meta: {
          payment_id: paymentId,
          user_id: params.userId,
          plan_id: params.planId,
        },
      }),
    });

    const data = (await resp.json()) as { status?: string; message?: string; data?: { link?: string } };
    if (!resp.ok || data.status !== 'success' || !data.data?.link) {
      const reason = data.message || 'Failed to initiate Flutterwave transaction.';
      await markPaymentFailed(paymentId, reason);
      throw new Error(reason);
    }

    await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.PAYMENTS,
      rowId: paymentId,
      data: {
        provider_ref: txRef,
      },
    });

    return {
      paymentId,
      provider: 'flutterwave',
      checkoutUrl: data.data.link,
      reference: txRef,
    };
  }

  // Mobile Money (MTN MoMo Collections API)
  if (!cfg.momoApiUser || !cfg.momoApiKey || !cfg.momoSubscriptionKey) {
    await markPaymentFailed(paymentId, 'Mobile Money credentials are not configured on server.');
    throw new Error('Mobile Money is not configured on this server. Add MOMO_API_USER, MOMO_API_KEY, and MOMO_SUBSCRIPTION_KEY.');
  }

  const msisdn = (params.phoneNumber || '').replace(/[^0-9]/g, '');
  if (msisdn.length < 8 || msisdn.length > 15) {
    await markPaymentFailed(paymentId, 'Invalid mobile money phone number.');
    throw new Error('Please provide a valid Mobile Money phone number (with country code).');
  }

  const token = await getMomoAccessToken();
  const referenceId = crypto.randomUUID();
  const resp = await fetch(`${cfg.momoBaseUrl}/collection/v1_0/requesttopay`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Reference-Id': referenceId,
      'X-Target-Environment': cfg.momoTargetEnv,
      'Ocp-Apim-Subscription-Key': cfg.momoSubscriptionKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: String(amount),
      currency: cfg.momoTargetEnv === 'sandbox' ? 'EUR' : currency,
      externalId: paymentId,
      payer: {
        partyIdType: 'MSISDN',
        partyId: msisdn,
      },
      payerMessage: `VIDORA ${plan.name} Storage`,
      payeeNote: `Payment ${paymentId}`,
    }),
  });

  if (!resp.ok && resp.status !== 202) {
    const errText = await resp.text();
    await markPaymentFailed(paymentId, `MoMo request rejected: ${errText}`);
    throw new Error('Mobile Money request could not be started.');
  }

  await tablesDB.updateRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.PAYMENTS,
    rowId: paymentId,
    data: {
      provider_ref: referenceId,
    },
  });

  return {
    paymentId,
    provider: 'mobile_money',
    reference: referenceId,
    requiresPolling: true,
  };
}

async function getMomoAccessToken(): Promise<string> {
  const cfg = getServerConfig();
  const basic = Buffer.from(`${cfg.momoApiUser}:${cfg.momoApiKey}`).toString('base64');
  const resp = await fetch(`${cfg.momoBaseUrl}/collection/token/`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Ocp-Apim-Subscription-Key': cfg.momoSubscriptionKey,
    },
  });
  const data = (await resp.json()) as { access_token?: string };
  if (!resp.ok || !data.access_token) {
    throw new Error('Failed to authenticate with Mobile Money gateway.');
  }
  return data.access_token;
}

export async function verifyAndActivatePayment(params: {
  paymentId: string;
  providerTransactionId?: string;
  stripeSessionId?: string;
}): Promise<{ status: 'completed' | 'pending' | 'failed'; message: string }> {
  const cfg = getServerConfig();
  const { tablesDB } = createAdminClients();

  const payment = await tablesDB.getRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.PAYMENTS,
    rowId: params.paymentId,
  });

  if (payment.status === 'completed') {
    return { status: 'completed', message: 'Storage plan is already active for this payment.' };
  }

  const provider = String(payment.provider) as PaymentProvider;

  if (provider === 'stripe') {
    if (!cfg.stripeSecretKey) throw new Error('Stripe secret key missing.');
    const sessionId = params.stripeSessionId || String(payment.provider_ref || '');
    if (!sessionId) return { status: 'pending', message: 'Awaiting Stripe checkout session.' };

    const resp = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${cfg.stripeSecretKey}` },
    });
    const session = (await resp.json()) as {
      payment_status?: string;
      amount_total?: number;
      currency?: string;
      metadata?: { payment_id?: string };
    };

    if (!resp.ok) {
      throw new Error('Unable to verify Stripe session.');
    }

    if (session.payment_status !== 'paid') {
      return { status: 'pending', message: 'Stripe payment has not settled yet.' };
    }

    if (
      session.metadata?.payment_id !== params.paymentId ||
      Number(session.amount_total || 0) < Math.round(Number(payment.amount) * 100)
    ) {
      await markPaymentFailed(params.paymentId, 'Stripe verification amount/metadata mismatch.');
      return { status: 'failed', message: 'Payment verification failed security checks.' };
    }

    await activateSubscriptionAfterVerifiedPayment(payment, sessionId);
    return { status: 'completed', message: 'Stripe payment verified. Storage upgraded!' };
  }

  if (provider === 'flutterwave') {
    if (!cfg.flutterwaveSecretKey) throw new Error('Flutterwave secret key missing.');
    const txId = params.providerTransactionId;
    if (!txId) {
      return { status: 'pending', message: 'Awaiting Flutterwave transaction ID.' };
    }

    const resp = await fetch(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(txId)}/verify`, {
      headers: { Authorization: `Bearer ${cfg.flutterwaveSecretKey}` },
    });
    const result = (await resp.json()) as {
      status?: string;
      data?: {
        status?: string;
        amount?: number;
        currency?: string;
        tx_ref?: string;
      };
    };

    if (!resp.ok || result.status !== 'success' || !result.data) {
      return { status: 'pending', message: 'Flutterwave verification pending.' };
    }

    if (
      result.data.status === 'successful' &&
      Number(result.data.amount || 0) >= Number(payment.amount) &&
      String(result.data.currency || '').toUpperCase() === String(payment.currency).toUpperCase() &&
      result.data.tx_ref === payment.provider_ref
    ) {
      await activateSubscriptionAfterVerifiedPayment(payment, txId);
      return { status: 'completed', message: 'Flutterwave payment verified. Storage upgraded!' };
    }

    if (result.data.status === 'failed') {
      await markPaymentFailed(params.paymentId, 'Flutterwave reported failed transaction.');
      return { status: 'failed', message: 'Flutterwave payment failed.' };
    }

    return { status: 'pending', message: 'Payment is still processing.' };
  }

  // Mobile Money
  const referenceId = String(payment.provider_ref || '');
  if (!referenceId) return { status: 'failed', message: 'Missing MoMo reference.' };

  const token = await getMomoAccessToken();
  const resp = await fetch(`${cfg.momoBaseUrl}/collection/v1_0/requesttopay/${encodeURIComponent(referenceId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Target-Environment': cfg.momoTargetEnv,
      'Ocp-Apim-Subscription-Key': cfg.momoSubscriptionKey,
    },
  });
  const data = (await resp.json()) as { status?: string; reason?: string };

  if (data.status === 'SUCCESSFUL') {
    await activateSubscriptionAfterVerifiedPayment(payment, referenceId);
    return { status: 'completed', message: 'Mobile Money payment confirmed. Storage upgraded!' };
  }
  if (data.status === 'FAILED' || data.status === 'REJECTED') {
    await markPaymentFailed(params.paymentId, data.reason || 'Mobile Money transfer declined.');
    return { status: 'failed', message: data.reason || 'Mobile Money payment failed.' };
  }

  return { status: 'pending', message: 'Waiting for customer approval on mobile handset.' };
}

export function verifyStripeWebhookSignature(rawBody: Buffer, sigHeader: string): boolean {
  const cfg = getServerConfig();
  if (!cfg.stripeWebhookSecret || !sigHeader) return false;

  const parts = sigHeader.split(',').reduce<Record<string, string>>((acc, part) => {
    const [k, v] = part.split('=');
    if (k && v) acc[k.trim()] = v.trim();
    return acc;
  }, {});

  const timestamp = parts.t;
  const v1 = parts.v1;
  if (!timestamp || !v1) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto
    .createHmac('sha256', cfg.stripeWebhookSecret)
    .update(signedPayload)
    .digest('hex');

  const expectedBuf = Buffer.from(expected);
  const sigBuf = Buffer.from(v1);
  if (expectedBuf.length !== sigBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, sigBuf);
}

async function markPaymentFailed(paymentId: string, reason: string): Promise<void> {
  const cfg = getServerConfig();
  const { tablesDB } = createAdminClients();
  try {
    await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.PAYMENTS,
      rowId: paymentId,
      data: {
        status: 'failed',
        failure_reason: reason.slice(0, 500),
      },
    });
  } catch {
    // ignore
  }
}

async function activateSubscriptionAfterVerifiedPayment(
  payment: Record<string, unknown>,
  providerRef: string
): Promise<void> {
  const cfg = getServerConfig();
  const { tablesDB } = createAdminClients();

  const userId = String(payment.user_id);
  const planId = String(payment.plan_id);
  const billingCycle = String(payment.billing_cycle) as BillingCycle;
  const paymentId = String(payment.payment_id);

  const plan = await tablesDB.getRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.STORAGE_PLANS,
    rowId: planId,
  });
  const storageBytes = Number(plan.storage_bytes);
  const now = new Date();
  const expiresAt = new Date(now);
  expiresAt.setDate(expiresAt.getDate() + (billingCycle === 'yearly' ? 365 : 30));

  // Mark payment completed
  await tablesDB.updateRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.PAYMENTS,
    rowId: paymentId,
    data: {
      status: 'completed',
      provider_ref: providerRef,
      verified_at: now.toISOString(),
    },
  });

  // Mark prior active subscriptions as cancelled/superseded
  const existingSubs = await tablesDB.listRows({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.SUBSCRIPTIONS,
    queries: [Query.equal('user_id', userId), Query.equal('status', 'active')],
  });
  for (const sub of existingSubs.rows) {
    await tablesDB.updateRow({
      databaseId: cfg.databaseId,
      tableId: COLLECTIONS.SUBSCRIPTIONS,
      rowId: sub.$id,
      data: {
        status: 'cancelled',
      },
    });
  }

  // Create active subscription
  const subscriptionId = `sub_${ID.unique()}`;
  await tablesDB.createRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.SUBSCRIPTIONS,
    rowId: subscriptionId,
    data: {
      subscription_id: subscriptionId,
      user_id: userId,
      plan_id: planId,
      plan_name: String(plan.name),
      storage_bytes: storageBytes,
      billing_cycle: billingCycle,
      status: 'active',
      provider: String(payment.provider),
      started_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
    },
  });

  // Upgrade user storage quota
  await tablesDB.updateRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.USERS,
    rowId: userId,
    data: {
      plan_id: planId,
      plan_name: String(plan.name),
      storage_limit: storageBytes,
    },
  });

  // Notify user
  const notifId = ID.unique();
  await tablesDB.createRow({
    databaseId: cfg.databaseId,
    tableId: COLLECTIONS.NOTIFICATIONS,
    rowId: notifId,
    data: {
      notification_id: notifId,
      user_id: userId,
      title: `${plan.name} Storage Activated`,
      message: `Your payment was verified and your storage quota is now updated to ${plan.name}.`,
      type: 'billing',
      is_read: false,
      created_at: now.toISOString(),
    },
  });

  await writeAdminLog({
    actorId: userId,
    actorEmail: String(payment.user_email || ''),
    action: 'SUBSCRIPTION_ACTIVATED',
    targetType: 'subscription',
    targetId: subscriptionId,
    details: `Plan ${plan.name} (${billingCycle}) activated via ${payment.provider}`,
  });
}
