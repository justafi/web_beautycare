'use client';
import { CalendarDays, CalendarPlus, ChevronDown, ClipboardList, Clock, History, LayoutDashboard, LogOut, Menu, Receipt, Scissors, Settings, Sparkles, User, UserCircle, Users, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '../api/client.js';
import { homeFor, useAuth } from '../context/AuthContext.jsx';
import { Button, cx } from './ui.jsx';

const Logo = ({ to = '/' }) => (
  <Link href={to} className="flex items-center gap-2 font-display text-2xl font-semibold text-rose-700">
    <Sparkles className="h-5 w-5" aria-hidden /> BeautyCare
  </Link>
);

function NavLink({ to, end, className, children }) {
  const pathname = usePathname();
  const isActive = end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);
  return <Link href={to} className={className({ isActive })} aria-current={isActive ? 'page' : undefined}>{children}</Link>;
}

const PUBLIC_LINKS = [['/', 'Beranda'], ['/profil', 'Profil'], ['/layanan', 'Layanan'], ['/terapis', 'Terapis']];
const ROLE_LABELS = { customer: 'Pelanggan', staff: 'Staf', admin: 'Admin' };
const PROFILE_PATHS = { customer: '/pelanggan/profil', staff: '/staff/profil' };

function getAccountLinks(role) {
  const links = [{ href: homeFor(role), label: 'Dashboard', Icon: LayoutDashboard }];
  if (PROFILE_PATHS[role]) links.push({ href: PROFILE_PATHS[role], label: 'Profil Akun', Icon: User });
  return links;
}

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getShortName(name, email) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return parts[0] || email || 'Akun';
}

function UserAvatar({ name, size = 'sm' }) {
  const initials = getInitials(name);
  const sizeCls = size === 'md' ? 'h-9 w-9 text-sm' : 'h-7 w-7 text-xs';
  return (
    <span className={cx('flex shrink-0 items-center justify-center rounded-full bg-blush-100 font-semibold text-rose-700', sizeCls)} aria-hidden="true">
      {initials || <User className={size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5'} />}
    </span>
  );
}

function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const enterOnOpenRef = useRef(false);
  const pathname = usePathname();
  const triggerId = useId();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return undefined;
    if (enterOnOpenRef.current) {
      enterOnOpenRef.current = false;
      menuRef.current?.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
    }
    const onDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) setOpen(false);
    };
    const onDocKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onDocKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onDocKey);
    };
  }, [open]);

  const onTriggerClick = (e) => {
    if (!open && e.detail === 0) enterOnOpenRef.current = true;
    setOpen((prev) => !prev);
  };

  const onTriggerKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (open) {
        menuRef.current?.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
      } else {
        enterOnOpenRef.current = true;
        setOpen(true);
      }
    }
  };

  const onMenuKeyDown = (e) => {
    if (e.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = [...(menuRef.current?.querySelectorAll('[role="menuitem"]') || [])];
    if (!items.length) return;
    e.preventDefault();
    const idx = items.indexOf(document.activeElement);
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? items.length - 1
        : idx < 0 ? 0
          : (idx + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
    items[next]?.focus({ preventScroll: true });
  };

  const roleLabel = ROLE_LABELS[user.role];
  const itemCls = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-charcoal transition-colors hover:bg-blush-50 hover:text-rose-700 focus-visible:bg-blush-50 focus-visible:text-rose-700';

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={onTriggerClick}
        onKeyDown={onTriggerKeyDown}
        className={cx(
          'inline-flex items-center gap-2 rounded-full border border-blush-200 bg-white px-2.5 py-1.5 transition-colors hover:bg-blush-50',
          open && 'border-rose-600 bg-blush-50',
        )}
      >
        <UserAvatar name={user.name} />
        <span className="max-w-[120px] truncate text-sm font-medium text-charcoal">
          {getShortName(user.name, user.email)}
        </span>
        <ChevronDown className={cx('h-4 w-4 shrink-0 text-mist transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-labelledby={triggerId}
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-blush-100 bg-white p-1.5 shadow-soft"
        >
          <div className="mb-1 border-b border-blush-100 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-charcoal">{user.name || 'Pengguna'}</p>
              {roleLabel && (
                <span className="shrink-0 rounded-full bg-blush-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                  {roleLabel}
                </span>
              )}
            </div>
            {user.email && <p className="mt-0.5 truncate text-xs text-mist">{user.email}</p>}
          </div>

          {getAccountLinks(user.role).map(({ href, label, Icon }) => (
            <Link key={href} href={href} role="menuitem" onClick={() => setOpen(false)} className={itemCls}>
              <Icon className="h-4 w-4 shrink-0 text-mist" aria-hidden="true" />
              {label}
            </Link>
          ))}

          <hr className="my-1 border-t border-blush-100" />

          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onLogout(); }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:bg-red-50"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            Keluar
          </button>
        </div>
      )}
    </div>
  );
}

export function PublicLayout({ children }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [salon, setSalon] = useState(null);
  const pathname = usePathname();
  const router = useRouter();
  const nav = (to) => router.push(to);
  const handleLogout = async () => {
    await logout();
    nav('/');
  };
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => { api.get('/salon').then((r) => setSalon(r.data)).catch(() => { }); }, []);

  const link = ({ isActive }) => cx('rounded-full px-3 py-1.5 text-sm transition-colors', isActive ? 'bg-blush-100 text-rose-700 font-medium' : 'text-mist hover:text-charcoal');
  const mobileLink = ({ isActive }) => cx(
    'block w-full rounded-2xl px-4 py-2.5 text-sm font-medium transition-colors',
    isActive ? 'bg-blush-100 text-rose-700' : 'text-mist hover:bg-blush-50 hover:text-charcoal'
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-blush-100 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <button className="-ml-2 rounded-full p-2 md:hidden" onClick={() => setOpen(true)} aria-label="Buka menu" aria-expanded={open}>
              <Menu className="h-6 w-6" />
            </button>
            <Logo />
          </div>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
            {PUBLIC_LINKS.map(([to, l]) => <NavLink key={to} to={to} end={to === '/'} className={link}>{l}</NavLink>)}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <UserMenu user={user} onLogout={handleLogout} />
            ) : (
              <>
                <Button size="sm" variant="ghost" onClick={() => nav('/masuk')}>Masuk</Button>
                <Button size="sm" onClick={() => nav('/daftar')}>Daftar</Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Side Drawer (Sisi Kiri) */}
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-charcoal/40 backdrop-blur-[1px]" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-soft">
            <div className="flex items-center justify-between border-b border-blush-100 px-5 py-4">
              <Logo />
              <button onClick={() => setOpen(false)} aria-label="Tutup menu" className="rounded-full p-1.5 text-mist hover:bg-blush-50 hover:text-charcoal">
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Navigasi mobile">
              {PUBLIC_LINKS.map(([to, l]) => (
                <NavLink key={to} to={to} end={to === '/'} className={mobileLink}>
                  {l}
                </NavLink>
              ))}

              {user && (
                <div className="mt-4 border-t border-blush-100 pt-4">
                  <div className="mb-2 flex items-center gap-3 rounded-2xl bg-blush-50/70 px-3 py-2.5">
                    <UserAvatar name={user.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-charcoal">{user.name || 'Pengguna'}</p>
                      <div className="flex items-center gap-1.5">
                        {ROLE_LABELS[user.role] && (
                          <span className="shrink-0 text-xs font-medium text-rose-700">{ROLE_LABELS[user.role]}</span>
                        )}
                        {user.email && <span className="truncate text-xs text-mist">· {user.email}</span>}
                      </div>
                    </div>
                  </div>
                  {getAccountLinks(user.role).map(({ href, label, Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setOpen(false)}
                      className="flex w-full items-center gap-2.5 rounded-2xl px-4 py-2.5 text-sm font-medium text-charcoal transition-colors hover:bg-blush-50 hover:text-rose-700"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-mist" aria-hidden="true" />
                      {label}
                    </Link>
                  ))}
                </div>
              )}
            </nav>

            <div className="mt-auto space-y-2 border-t border-blush-100 p-4">
              {user ? (
                <button
                  type="button"
                  onClick={() => { setOpen(false); handleLogout(); }}
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-red-200 bg-red-50/60 px-4 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-100"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Keluar
                </button>
              ) : (
                <>
                  <Button size="sm" variant="outline" className="w-full justify-center" onClick={() => nav('/masuk')}>Masuk</Button>
                  <Button size="sm" className="w-full justify-center" onClick={() => nav('/daftar')}>Daftar</Button>
                </>
              )}
            </div>
          </aside>
        </div>
      )}

      <main className="flex-1">{children}</main>
      <Footer salon={salon} />
    </div>
  );
}

function Footer({ salon }) {
  const s = salon?.salon;
  return (
    <footer className="mt-10 border-t border-blush-100 bg-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:grid-cols-3">
        <div>
          <Logo />
          <p className="mt-3 text-sm text-mist">{s?.tagline || 'Salon dan klinik kecantikan.'}</p>
        </div>
        <div className="text-sm text-mist">
          <p className="mb-2 font-display text-lg text-charcoal">Kontak</p>
          <p>{s?.address}</p>
          <p>{s?.phone}</p>
          <p>{s?.email}</p>
          {s?.instagram && <p>{s.instagram}</p>}
        </div>
        <div className="text-sm text-mist">
          <p className="mb-2 font-display text-lg text-charcoal">Jam operasional</p>
          <HoursList hours={salon?.hours} compact />
        </div>
      </div>
      <p className="border-t border-blush-100 py-4 text-center text-xs text-mist">© {new Date().getFullYear()} BeautyCare. Semua hak dilindungi.</p>
    </footer>
  );
}

const DAY = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export function HoursList({ hours, compact }) {
  if (!hours) return null;
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <ul className={compact ? 'space-y-0.5' : 'divide-y divide-blush-100'}>
      {order.map((d) => {
        const h = hours.find((x) => x.day_of_week === d);
        return (
          <li key={d} className={cx('flex justify-between gap-6', !compact && 'py-2')}>
            <span>{DAY[d]}</span>
            <span>{!h || h.is_closed ? 'Tutup' : `${h.open_time} – ${h.close_time}`}</span>
          </li>
        );
      })}
    </ul>
  );
}

const MENUS = {
  customer: [
    ['/pelanggan', 'Buat Reservasi', CalendarPlus, true],
    ['/pelanggan/aktif', 'Reservasi Aktif', ClipboardList],
    ['/pelanggan/jadwal', 'Jadwal', CalendarDays],
    ['/pelanggan/riwayat', 'Riwayat', History],
    ['/pelanggan/profil', 'Profil', UserCircle],
  ],
  staff: [
    ['/staff', 'Jadwal Pelayanan', CalendarDays, true],
    ['/staff/ketersediaan', 'Ketersediaan', Clock],
    ['/staff/profil', 'Profil', UserCircle],
  ],
  admin: [
    ['/admin', 'Dashboard', LayoutDashboard, true],
    ['/admin/reservasi', 'Reservasi', ClipboardList],
    ['/admin/layanan', 'Layanan', Scissors],
    ['/admin/staf', 'Staf & Terapis', Users],
    ['/admin/jam', 'Jam Operasional', Settings],
    ['/admin/transaksi', 'Rekap Transaksi', Receipt],
  ],
};
const TITLES = { customer: 'Area Pelanggan', staff: 'Area Staf', admin: 'Panel Admin' };

export function DashboardLayout({ role, children }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const nav = (to) => router.push(to);
  useEffect(() => setOpen(false), [pathname]);
  const items = MENUS[role];
  const item = ({ isActive }) => cx('flex items-center gap-3 rounded-2xl px-4 py-2.5 text-sm font-medium', isActive ? 'bg-blush-100 text-rose-700' : 'text-mist hover:bg-blush-50 hover:text-charcoal');
  const sidebar = (
    <div className="flex h-full min-h-full flex-col">
      <div className="px-5 pb-3 pt-5"><Logo to="/" /><p className="mt-1 text-xs text-mist">{TITLES[role]}</p></div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3" aria-label="Menu dashboard">
        {items.map(([to, label, Icon, end]) => <NavLink key={to} to={to} end={end} className={item}><Icon className="h-4 w-4" aria-hidden />{label}</NavLink>)}
      </nav>
      <div className="mt-auto border-t border-blush-100 p-4">
        <p className="truncate text-sm font-medium">{user?.name}</p>
        <p className="truncate text-xs text-mist">{user?.email}</p>
        <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => { logout(); nav('/'); }}><LogOut className="h-4 w-4" />Keluar</Button>
      </div>
    </div>
  );
  return (
    <div className="min-h-dvh lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 overflow-y-auto border-r border-blush-100 bg-white lg:block">{sidebar}</aside>
      <div className="flex items-center gap-2 border-b border-blush-100 bg-white px-4 py-3 lg:hidden">
        <button onClick={() => setOpen(true)} aria-label="Buka menu" className="-ml-2 rounded-full p-2"><Menu className="h-6 w-6" /></button>
        <Logo to="/" />
      </div>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-charcoal/40" onClick={() => setOpen(false)} />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-soft">
            <button onClick={() => setOpen(false)} aria-label="Tutup menu" className="absolute right-3 top-3 rounded-full p-2"><X className="h-5 w-5" /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-7">{children}</main>
    </div>
  );
}