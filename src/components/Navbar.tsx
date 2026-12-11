import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Heart,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/appwrite';
import { formatRwf } from '../lib/format';
import { NotificationDoc } from '../types/vidora';
import { RwaLogo } from './RwaLogo';

export function Navbar() {
  const { authUser, profile, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);

  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!authUser) {
      setNotifications([]);
      return;
    }
    apiFetch<{ notifications: NotificationDoc[] }>('/api/notifications')
      .then((res) => setNotifications(res.notifications || []))
      .catch(() => {});
  }, [authUser, location.pathname]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const navLinks = [
    { label: 'AHABANZA', to: '/' },
    { label: 'FILIME', to: '/movies' },
    { label: 'SHAKISHA', to: '/search' },
    { label: 'URUTONDE', to: '/watchlist' },
  ];

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const displayName = profile?.name || authUser?.name || 'Umukoresha';
  const displayEmail = profile?.email || authUser?.email || '';
  const initial = (displayName.trim()[0] || 'R').toUpperCase();

  async function handleOpenNotif() {
    const next = !notifOpen;
    setNotifOpen(next);
    setUserMenuOpen(false);
    if (next && unreadCount > 0) {
      try {
        await apiFetch('/api/notifications/read', { method: 'POST' });
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      } catch {
        // ignore
      }
    }
  }

  async function handleLogout() {
    setUserMenuOpen(false);
    setMobileOpen(false);
    await logout();
    navigate('/');
  }

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-black/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: Brand & Nav Links */}
        <div className="flex items-center gap-6 lg:gap-8">
          <RwaLogo />

          <nav className="hidden md:flex items-center gap-1.5">
            {navLinks.map((item) => {
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`rounded-lg px-3.5 py-2 text-[11px] font-bold tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border border-[#FF5C00]/30 bg-[#141110] text-[#FF5C00]'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right: Search, Bell, VIP PLANS, Wallet, User Menu */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Link
            to="/search"
            aria-label="Shakisha"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
          >
            <Search className="h-4 w-4" />
          </Link>

          {authUser && (
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={handleOpenNotif}
                aria-label="Amakuru"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#FF5C00] transition-colors hover:bg-white/5"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#FF5C00]" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-white/10 bg-[#0B0D12] shadow-2xl">
                  <div className="border-b border-white/[0.08] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white">
                    Amakuru Mashya
                  </div>
                  <div className="max-h-72 divide-y divide-white/[0.06] overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500">Nta makuru mashya ahari.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.$id} className="p-3.5 text-xs">
                          <p className="font-semibold text-white">{n.title}</p>
                          <p className="mt-1 text-slate-400">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <Link
            to="/vip"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#FF5C00]/35 bg-[#FF5C00]/15 px-3.5 py-2 text-[11px] font-extrabold tracking-wider text-[#FF5C00] transition-colors hover:bg-[#FF5C00]/25 whitespace-nowrap shrink-0"
          >
            <Star className="h-3.5 w-3.5 fill-current" />
            <span>VIP PLANS</span>
          </Link>

          {authUser ? (
            <>
              <Link
                to="/wallet"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E1016] px-3 py-2 text-[11px] font-bold tabular-nums text-white transition-colors hover:border-[#FF5C00]/40 whitespace-nowrap shrink-0"
              >
                <Wallet className="h-3.5 w-3.5 text-[#FF5C00]" />
                <span>{formatRwf(profile?.wallet_balance || 0)}</span>
              </Link>

              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen((prev) => !prev);
                    setNotifOpen(false);
                  }}
                  aria-label="Konti yawe"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#FF5C00]/40 bg-[#FF5C00]/20 text-xs font-bold text-[#FF5C00] transition-colors hover:bg-[#FF5C00]/30"
                >
                  {initial}
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-white/10 bg-[#0A0B0F] shadow-2xl">
                    <div className="border-b border-white/[0.08] px-4 py-3">
                      <p className="truncate text-sm font-bold text-white">{displayName}</p>
                      <p className="truncate text-xs text-slate-400">{displayEmail}</p>
                    </div>
                    <div className="p-1.5 text-sm">
                      <Link
                        to={profile?.role === 'admin' ? '/admin' : '/profile'}
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-slate-200 hover:bg-white/[0.05]"
                      >
                        <LayoutDashboard className="h-4 w-4 text-[#FF5C00]" />
                        <span>Dashboard</span>
                      </Link>
                      <Link
                        to="/wallet"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-slate-200 hover:bg-white/[0.05]"
                      >
                        <Wallet className="h-4 w-4 text-[#FF5C00]" />
                        <span>Wallet</span>
                      </Link>
                      <Link
                        to="/watchlist"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-slate-200 hover:bg-white/[0.05]"
                      >
                        <Heart className="h-4 w-4 text-[#FF5C00]" />
                        <span>Urutonde Rwanjye</span>
                      </Link>
                    </div>
                    <div className="border-t border-white/[0.08] p-1.5">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-red-400 hover:bg-red-500/10"
                      >
                        <LogOut className="h-4 w-4" />
                        <span>Sohoka (Logout)</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-white/5"
              >
                Injira
              </Link>
              <Link
                to="/register"
                className="rounded-lg bg-[#FF5C00] px-3.5 py-2 text-xs font-extrabold text-black hover:bg-[#FF7020]"
              >
                Iyandikishe
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Funga menu' : 'Fungura menu'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/5 md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-white/[0.08] bg-[#08090D] px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1">
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[42px] items-center rounded-lg px-3 text-xs font-bold tracking-wider text-slate-200 hover:bg-white/5"
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/vip"
              onClick={() => setMobileOpen(false)}
              className="flex min-h-[42px] items-center gap-2 rounded-lg px-3 text-xs font-bold tracking-wider text-[#FF5C00] hover:bg-white/5"
            >
              <Star className="h-3.5 w-3.5 fill-current" />
              <span>VIP PLANS</span>
            </Link>
            {!authUser && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[42px] items-center justify-center rounded-lg border border-white/15 text-xs font-bold text-white"
                >
                  Injira
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="flex min-h-[42px] items-center justify-center rounded-lg bg-[#FF5C00] text-xs font-extrabold text-black"
                >
                  Iyandikishe
                </Link>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
