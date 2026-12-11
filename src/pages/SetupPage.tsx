import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, Database, Loader2, Server, ShieldAlert } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';

const ENV_TEMPLATE = `APP_URL="https://your-vidora-domain.com"

# Appwrite Client + Server
VITE_APPWRITE_ENDPOINT="https://fra.cloud.appwrite.io/v1"
VITE_APPWRITE_PROJECT_ID="6b1a94c6001e3523bcfd"
VITE_APPWRITE_DATABASE_ID="vidora_db"
VITE_APPWRITE_VIDEOS_BUCKET_ID="vidora_videos"
VITE_APPWRITE_THUMBNAILS_BUCKET_ID="vidora_thumbnails"

APPWRITE_ENDPOINT="https://fra.cloud.appwrite.io/v1"
APPWRITE_PROJECT_ID="6b1a94c6001e3523bcfd"
APPWRITE_API_KEY="YOUR_APPWRITE_SERVER_API_KEY"
APPWRITE_DATABASE_ID="vidora_db"
APPWRITE_VIDEOS_BUCKET_ID="vidora_videos"
APPWRITE_THUMBNAILS_BUCKET_ID="vidora_thumbnails"
INITIAL_ADMIN_EMAIL="admin@yourdomain.com"

# Payment Verification Secrets (Server-side only)
STRIPE_SECRET_KEY=""
STRIPE_WEBHOOK_SECRET=""
FLUTTERWAVE_SECRET_KEY=""
FLUTTERWAVE_SECRET_HASH=""
MOMO_BASE_URL="https://sandbox.momodeveloper.mtn.com"
MOMO_API_USER=""
MOMO_API_KEY=""
MOMO_SUBSCRIPTION_KEY=""`;

export function SetupPage() {
  const { config, refreshConfig } = useAuth();
  const [endpoint, setEndpoint] = useState(config?.endpoint || 'https://fra.cloud.appwrite.io/v1');
  const [projectId, setProjectId] = useState(config?.projectId || '6b1a94c6001e3523bcfd');
  const [apiKey, setApiKey] = useState('');
  const [databaseId, setDatabaseId] = useState(config?.databaseId || 'vidora_db');
  const [videosBucketId, setVideosBucketId] = useState(config?.videosBucketId || 'vidora_videos');
  const [thumbnailsBucketId, setThumbnailsBucketId] = useState(
    config?.thumbnailsBucketId || 'vidora_thumbnails'
  );

  React.useEffect(() => {
    if (config) {
      if (config.endpoint) setEndpoint(config.endpoint);
      if (config.projectId) setProjectId(config.projectId);
      if (config.databaseId) setDatabaseId(config.databaseId);
      if (config.videosBucketId) setVideosBucketId(config.videosBucketId);
      if (config.thumbnailsBucketId) setThumbnailsBucketId(config.thumbnailsBucketId);
    }
  }, [config]);

  const [provisioning, setProvisioning] = useState(false);
  const [report, setReport] = useState<{
    databaseId: string;
    collectionsCreated: string[];
    bucketsCreated: string[];
    plansSeeded: number;
    warnings: string[];
  } | null>(null);
  const [error, setError] = useState('');
  const [copiedEnv, setCopiedEnv] = useState(false);

  async function handleProvision(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setReport(null);
    setProvisioning(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        report: {
          databaseId: string;
          collectionsCreated: string[];
          bucketsCreated: string[];
          plansSeeded: number;
          warnings: string[];
        };
      }>('/api/setup/provision', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify(
          apiKey.trim()
            ? {
                endpoint,
                projectId,
                apiKey: apiKey.trim(),
                databaseId,
                videosBucketId,
                thumbnailsBucketId,
              }
            : {}
        ),
      });
      setReport(res.report);
      await refreshConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Provisioning failed.');
    } finally {
      setProvisioning(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#050608] text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="border-b border-white/[0.08] pb-8">
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">
            Cloud Backend Setup &amp; Provisioning
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
            Configure environment credentials and initialize all 10 database tables, indexes, and storage buckets in one step.
          </p>
        </div>

        {/* Live Status Strip */}
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14] p-4">
            <p className="text-xs text-slate-400">Backend Credentials</p>
            <p
              className={`mt-1.5 text-sm font-semibold ${
                config?.configured ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {config?.configured ? 'Connected via Environment' : 'Awaiting Environment Variables'}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14] p-4">
            <p className="text-xs text-slate-400">Database &amp; Buckets Schema</p>
            <p
              className={`mt-1.5 text-sm font-semibold ${
                config?.schemaReady ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {config?.schemaReady ? 'Provisioned & Ready' : 'Not Provisioned Yet'}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0E14] p-4">
            <p className="text-xs text-slate-400">Payment Gateways</p>
            <p className="mt-1.5 text-xs text-slate-300">
              Stripe: {config?.providers.stripe ? 'Ready' : 'Off'} · Flutterwave:{' '}
              {config?.providers.flutterwave ? 'Ready' : 'Off'} · MoMo:{' '}
              {config?.providers.mobile_money ? 'Ready' : 'Off'}
            </p>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Instructions + Env Template */}
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B0E14] p-6">
              <div className="flex items-center gap-2.5">
                <Server className="h-5 w-5 text-blue-400" />
                <h2 className="font-display text-lg font-semibold text-white">
                  01. Configure Cloud Project
                </h2>
              </div>
              <ol className="mt-4 list-decimal space-y-2.5 pl-5 text-sm leading-relaxed text-slate-300">
                <li>
                  Create a backend project in your cloud console and copy your <strong>Project ID</strong> and <strong>API Endpoint</strong>.
                </li>
                <li>
                  Under <strong>Overview → Platforms</strong>, add a <strong>Web App</strong> platform matching your domain hostname (e.g. <code className="font-mono text-xs text-blue-300">{window.location.hostname}</code>) so browser Auth &amp; chunked Storage uploads succeed.
                </li>
                <li>
                  Under <strong>Overview → API Keys</strong>, create a server key with scopes: <code className="font-mono text-xs text-slate-200">databases.read/write</code>, <code className="font-mono text-xs text-slate-200">collections.read/write</code>, <code className="font-mono text-xs text-slate-200">attributes.read/write</code>, <code className="font-mono text-xs text-slate-200">indexes.read/write</code>, <code className="font-mono text-xs text-slate-200">documents.read/write</code>, <code className="font-mono text-xs text-slate-200">buckets.read/write</code>, <code className="font-mono text-xs text-slate-200">files.read/write</code>, and <code className="font-mono text-xs text-slate-200">users.read/write</code>.
                </li>
                <li>
                  Add the variables below to your deployment secrets or <code className="font-mono text-xs text-blue-300">.env</code> file and restart the server.
                </li>
              </ol>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B0E14] p-6">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-base font-semibold text-white">
                  Environment Variables (.env)
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(ENV_TEMPLATE);
                    setCopiedEnv(true);
                    window.setTimeout(() => setCopiedEnv(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5"
                >
                  {copiedEnv ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedEnv ? 'Copied' : 'Copy Template'}</span>
                </button>
              </div>
              <pre className="mt-4 overflow-x-auto rounded-xl border border-white/10 bg-[#050608] p-4 font-mono text-xs leading-relaxed text-slate-300">
                {ENV_TEMPLATE}
              </pre>
            </div>
          </div>

          {/* Schema Provisioner Form */}
          <div className="space-y-6 lg:col-span-5">
            <form
              onSubmit={handleProvision}
              className="rounded-2xl border border-white/[0.08] bg-[#0B0E14] p-6 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <Database className="h-5 w-5 text-blue-400" />
                <h2 className="font-display text-lg font-semibold text-white">
                  02. Provision Database Schema
                </h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                {config?.configured
                  ? 'Server credentials are loaded. Click below to create any missing tables, indexes, buckets, and default storage plans.'
                  : 'Enter your backend credentials below to bootstrap your database & buckets directly (never stored in browser storage).'}
              </p>

              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-950/30 p-3 text-xs text-red-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              {report && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 p-3.5 text-xs text-emerald-200 space-y-1">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span>Cloud Schema Provisioned</span>
                  </div>
                  <p>Database: {report.databaseId}</p>
                  <p>Tables created: {report.collectionsCreated.length || 'All verified'}</p>
                  <p>Buckets created: {report.bucketsCreated.length || 'All verified'}</p>
                  <p>Storage plans seeded: {report.plansSeeded}</p>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300">API Endpoint</label>
                <input
                  type="url"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#050608] px-3 py-2 font-mono text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Project ID</label>
                <input
                  type="text"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  placeholder="66f1a2b3c4d5..."
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#050608] px-3 py-2 font-mono text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">
                  Server API Key {config?.configured ? '(optional if set in env)' : '(required)'}
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="standard_..."
                  className="mt-1 w-full rounded-lg border border-white/10 bg-[#050608] px-3 py-2 font-mono text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400">Database ID</label>
                  <input
                    type="text"
                    value={databaseId}
                    onChange={(e) => setDatabaseId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#050608] px-2.5 py-1.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400">Videos Bucket</label>
                  <input
                    type="text"
                    value={videosBucketId}
                    onChange={(e) => setVideosBucketId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#050608] px-2.5 py-1.5 font-mono text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400">Thumb Bucket</label>
                  <input
                    type="text"
                    value={thumbnailsBucketId}
                    onChange={(e) => setThumbnailsBucketId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#050608] px-2.5 py-1.5 font-mono text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={provisioning}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60"
              >
                {provisioning && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{provisioning ? 'Provisioning Schema...' : 'Run Schema Provisioner'}</span>
              </button>
            </form>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B0E14] p-6">
              <h3 className="font-display text-base font-semibold text-white">
                Included Serverless Functions
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Deployable serverless handlers in <code className="font-mono text-blue-300">/appwrite-functions/</code>:
              </p>
              <ul className="mt-3 space-y-2 text-xs text-slate-300">
                <li>
                  <code className="font-mono text-white">verify-payment</code> — Verifies Stripe/Flutterwave transactions and updates user quota.
                </li>
                <li>
                  <code className="font-mono text-white">calculate-storage</code> — Event-driven user storage usage synchronization.
                </li>
                <li>
                  <code className="font-mono text-white">expire-subscriptions</code> — Scheduled CRON expiring elapsed storage tiers.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
