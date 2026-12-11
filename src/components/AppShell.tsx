import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  HardDrive,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings2,
  Shield,
  UploadCloud,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatBytes } from '../lib/format';

interface AppShellProps {
  title: string;
  breadcrumb: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({ title, breadcrumb, action, children }: AppShellProps) {
  const { profile, authUser, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
    { label: 'Upload Video', to: '/upload', icon: UploadCloud },
    { label: 'Storage & Plans', to: '/storage', icon: HardDrive },
    { label: 'Profile', to: '/profile', icon: User },
    { label: 'Support', to: '/support', icon: HelpCircle },
    ...(profile?.role === 'admin'
      ? [
          { label: 'Admin Console', to: '/admin', icon: Shield },
          { label: 'System Setup', to: '/setup', icon: Settings2 },
        ]
      : []),
  ];

  const storageUsed = Number(profile?.storage_used || 0);
  const storageLimit = Math.max(1, Number(profile?.storage_limit || 2 * 1024 * 1024 * 1024));
  const usedPercent = Math.min(100, Math.round((storageUsed / storageLimit) * 100));

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#0B0E14] px-4 py-5">
      <div>
        <Link
          to="/"
          className="mb-8 flex items-center gap-2.5 px-2 text-lg font-bold tracking-tight text-white"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-xs font-bold text-white">
            V
          </span>
          <span className="font-display">VIDORA</span>
        </Link>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={`flex min-h-[40px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/15 text-blue-400'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-4 border-t border-white/[0.08] pt-4">
        {profile && (
          <div className="rounded-xl border border-white/[0.08] bg-[#050608] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">{profile.plan_name} Plan</span>
              <span className="font-mono tabular-nums text-slate-400">{usedPercent}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-blue-500 transition-all"
                style={{ width: `${usedPercent}%` }}
              />
            </div>
            <p className="mt-2 text-xs font-mono tabular-nums text-slate-400">
              {formatBytes(storageUsed)} / {formatBytes(storageLimit)}
            </p>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-200">
              {profile?.name || authUser?.name || 'Creator'}
            </p>
            <p className="truncate text-xs text-slate-500">
              {profile?.email || authUser?.email || ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#050608] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-white/[0.08] lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 w-64 border-r border-white/[0.08]">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
              className="absolute right-3 top-4 inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#050608]/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/5 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-400">{breadcrumb}</p>
              <h1 className="truncate text-lg font-semibold text-white">{title}</h1>
            </div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
