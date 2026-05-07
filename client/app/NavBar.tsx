'use client';

import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { getUser, clearAuth, libraryApi } from '@/lib/api';
import { useEffect, useState, useRef } from 'react';

function clearSearch() {
  try {
    sessionStorage.removeItem('search_query');
    sessionStorage.removeItem('search_results');
  } catch { /* ignore */ }
  try { window.dispatchEvent(new CustomEvent('gt:clear-search')); } catch { /* ignore */ }
}

// ─── Thèmes ──────────────────────────────────────────────────────────────────

const THEMES = [
  { key: 'slate', label: 'Slate',  emoji: '🌙', desc: 'Sombre (défaut)' },
  { key: 'amoled', label: 'AMOLED', emoji: '⚫', desc: 'Noir pur' },
  { key: 'navy',   label: 'Navy',   emoji: '🌊', desc: 'Bleu profond' },
  { key: 'cyber',  label: 'Cyber',  emoji: '🔮', desc: 'Cyberpunk violet' },
] as const;

type ThemeKey = typeof THEMES[number]['key'];

function useTheme() {
  const [theme, setThemeState] = useState<ThemeKey>('slate');

  useEffect(() => {
    try {
      const stored = localStorage.getItem('gt_theme') as ThemeKey | null;
      if (stored) setThemeState(stored);
    } catch { /* ignore */ }
  }, []);

  const setTheme = (t: ThemeKey) => {
    setThemeState(t);
    try { localStorage.setItem('gt_theme', t); } catch { /* ignore */ }
    if (t === 'slate') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', t);
    }
  };

  return { theme, setTheme };
}

function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const t = setTimeout(() => document.addEventListener('mousedown', handler), 50);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', handler); };
  }, [open]);

  const current = THEMES.find((t) => t.key === theme) ?? THEMES[0];

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        title={`Thème : ${current.label}`}
        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg transition-all text-gray-400 hover:text-white hover:bg-white/5 ${open ? 'bg-white/5 text-white' : ''}`}
      >
        {/* Palette SVG icon */}
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
          <path fillRule="evenodd" d="M4 2a2 2 0 00-2 2v11a3 3 0 106 0V4a2 2 0 00-2-2H4zm1 14a1 1 0 100-2 1 1 0 000 2zm5-1.757l4.9-4.9a2 2 0 000-2.828L13.485 5.1a2 2 0 00-2.828 0L10 5.757v8.486zM16 18H9.071l6-6H16a2 2 0 012 2v2a2 2 0 01-2 2z" clipRule="evenodd" />
        </svg>
        <svg viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5"
          className={`w-2.5 h-2.5 transition-transform hidden sm:block ${open ? 'rotate-180' : ''}`}>
          <path d="M1 1l4 4 4-4"/>
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-50 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl shadow-black/60 py-1.5 min-w-[180px] overflow-hidden">
          <p className="text-[10px] text-gray-600 uppercase tracking-wider px-3 pb-1.5 pt-0.5">Thème</p>
          {THEMES.map((t) => (
            <button
              key={t.key}
              onClick={() => { setTheme(t.key); setOpen(false); }}
              className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center gap-2.5 ${
                t.key === theme
                  ? 'text-white font-semibold bg-slate-700/60'
                  : 'text-gray-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              <span className="text-base leading-none">{t.emoji}</span>
              <span className="flex-1">{t.label}</span>
              <span className="text-[10px] text-gray-500">{t.desc}</span>
              {t.key === theme && <span className="text-xs text-blue-400">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Nav groups ───────────────────────────────────────────────────────────────

type NavLink = {
  href: string;
  label: string;
  desc: string;
  icon: string;
  exact?: boolean;
  badge?: React.ReactNode;
};

type NavGroupDef = {
  key: string;
  label: string;
  color: string;
  links: NavLink[];
};

// ─── Dropdown groupe ──────────────────────────────────────────────────────────

function NavGroupDropdown({
  group,
  isActive,
  pathname,
}: {
  group: NavGroupDef;
  isActive: boolean;
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ref   = useRef<HTMLDivElement>(null);

  const openMenu  = () => { clearTimeout(timer.current); setOpen(true); };
  const closeMenu = (delay = 120) => { timer.current = setTimeout(() => setOpen(false), delay); };

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div
      ref={ref}
      className="relative"
      onMouseEnter={openMenu}
      onMouseLeave={() => closeMenu()}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1 text-sm px-2.5 py-1.5 rounded-lg transition-all font-medium ${
          isActive
            ? 'text-white bg-white/8 border border-white/10'
            : 'text-gray-400 hover:text-white hover:bg-white/5'
        }`}
      >
        {group.label}
        <svg viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="2"
          className={`w-2.5 h-2.5 mt-px transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>
          <path d="M1 1l4 4 4-4"/>
        </svg>
      </button>

      {open && (
        <div
          className="absolute left-0 top-full mt-1.5 z-50 min-w-[220px] overflow-hidden rounded-xl border border-slate-700 shadow-2xl shadow-black/70"
          style={{ background: 'rgba(13,21,38,0.98)', backdropFilter: 'blur(12px)' }}
          onMouseEnter={openMenu}
          onMouseLeave={() => closeMenu()}
        >
          <div className="px-3 py-2 border-b border-slate-700/60"
            style={{ background: `linear-gradient(135deg, ${group.color}18, transparent)` }}>
            <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: group.color }}>
              {group.label}
            </span>
          </div>

          <div className="py-1.5">
            {group.links.map((link) => {
              const active = link.exact
                ? pathname === link.href
                : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => { setOpen(false); if (link.href === '/') clearSearch(); }}
                  className={`flex items-center gap-3 px-3 py-2.5 mx-1.5 rounded-lg transition-all ${
                    active
                      ? 'bg-white/8 text-white'
                      : 'text-gray-300 hover:bg-slate-700/60 hover:text-white'
                  }`}
                >
                  <span className="text-base leading-none flex-shrink-0">{link.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-medium leading-none">{link.label}</span>
                      {link.badge}
                    </div>
                    <p className="text-[11px] text-gray-500 mt-0.5 leading-tight">{link.desc}</p>
                  </div>
                  {active && (
                    <span className="w-1 h-1 rounded-full flex-shrink-0" style={{ background: group.color }} />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── NavBar ───────────────────────────────────────────────────────────────────

let statsCache: { playing: number; expiresAt: number } | null = null;

export default function NavBar() {
  const router   = useRouter();
  const pathname = usePathname();
  const [user, setUser]               = useState<{ username: string } | null>(null);
  const [menuOpen, setMenuOpen]       = useState(false);
  const [playingCount, setPlayingCount] = useState<number | null>(null);

  // ── Hide on scroll down, show on scroll up ───────────────────────────────
  const [hidden, setHidden] = useState(false);
  const lastScrollY = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - lastScrollY.current;

      if (currentY < 80) {
        // Toujours visible proche du haut
        setHidden(false);
      } else if (delta > 6) {
        // Scroll vers le bas → masquer
        setHidden(true);
      } else if (delta < -6) {
        // Scroll vers le haut → afficher
        setHidden(false);
      }

      lastScrollY.current = currentY;
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Ferme menu mobile quand hidden
  useEffect(() => {
    if (hidden) setMenuOpen(false);
  }, [hidden]);

  useEffect(() => {
    const u = getUser();
    setUser(u);
    setMenuOpen(false);
    if (u) {
      const now = Date.now();
      if (statsCache && now < statsCache.expiresAt) {
        setPlayingCount(statsCache.playing);
      } else {
        libraryApi.getMyStats()
          .then((s) => {
            const playing = s.byStatus['PLAYING'] || 0;
            statsCache = { playing, expiresAt: now + 2 * 60 * 1000 };
            setPlayingCount(playing);
          })
          .catch(() => {});
      }
    } else {
      setPlayingCount(null);
    }
  }, [pathname]);

  const logout = () => {
    clearAuth();
    setUser(null);
    setMenuOpen(false);
    router.push('/login');
  };

  const playingBadge = (playingCount != null && playingCount > 0) ? (
    <span className="bg-violet-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full leading-none badge-pulse">
      {playingCount}
    </span>
  ) : null;

  // ── Groupes de navigation ─────────────────────────────────────────────────

  const collectionGroup: NavGroupDef = {
    key: 'collection',
    label: 'Collection',
    color: '#8b5cf6',
    links: [
      { href: '/library',       label: 'Bibliothèque', desc: 'Tous tes jeux suivis',       icon: '🎮', badge: playingBadge },
      { href: '/library/stats', label: 'Statistiques', desc: 'Analyse ta bibliothèque',    icon: '📊' },
      { href: '/lists',         label: 'Mes listes',   desc: 'Listes personnalisées',       icon: '📋' },
      { href: '/trophies',      label: 'Trophées',     desc: 'Badges & succès secrets',     icon: '🏆' },
    ],
  };

  const discoveryGroup: NavGroupDef = {
    key: 'discovery',
    label: 'Découverte',
    color: '#f59e0b',
    links: [
      { href: '/feed/trending',   label: 'Tendances',       desc: 'Reviews populaires du moment', icon: '🔥' },
      { href: '/lists/explore',   label: 'Explorer',        desc: 'Listes de la communauté',      icon: '🌍' },
    ],
  };

  const socialGroup: NavGroupDef = {
    key: 'social',
    label: 'Social',
    color: '#06b6d4',
    links: [
      { href: '/feed',    label: 'Mon feed',  desc: 'Activité de tes abonnements', icon: '📰' },
      { href: '/players', label: 'Joueurs',   desc: 'Découvrir des profils',       icon: '👥' },
    ],
  };

  const isCollectionActive = pathname.startsWith('/library') || pathname.startsWith('/lists') || pathname.startsWith('/trophies');
  const isDiscoveryActive  = pathname.startsWith('/feed/trending') || pathname.startsWith('/lists/explore');
  const isSocialActive     = (pathname.startsWith('/feed') && !pathname.startsWith('/feed/trending')) || pathname.startsWith('/players');

  return (
    <nav
      className="bg-slate-900/95 backdrop-blur border-b border-slate-700/60 sticky top-0 z-50 transition-transform duration-300"
      style={{
        boxShadow: '0 1px 0 rgba(124,58,237,0.12), 0 4px 20px rgba(0,0,0,0.5)',
        transform: hidden ? 'translateY(-100%)' : 'translateY(0)',
      }}
    >
      {/* ── Main bar ── */}
      <div className="px-4 sm:px-6 py-2 flex items-center gap-3">

        {/* Logo */}
        <Link
          href="/"
          onClick={clearSearch}
          className="flex items-center gap-2 flex-shrink-0 group"
        >
          <span className="w-7 h-7 flex items-center justify-center rounded-lg bg-violet-600/20 border border-violet-500/30 group-hover:bg-violet-600/30 transition-colors"
            style={{ boxShadow: '0 0 10px rgba(124,58,237,0.25)' }}>
            <svg viewBox="0 0 24 24" fill="none" className="w-3.5 h-3.5 text-violet-400" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="2" y="6" width="20" height="12" rx="5"/>
              <path d="M7 12h4M9 10v4"/>
              <circle cx="16" cy="11" r=".8" fill="currentColor" stroke="none"/>
              <circle cx="15" cy="13.5" r=".8" fill="currentColor" stroke="none"/>
            </svg>
          </span>
          <span className="flex flex-col items-start">
            <span className="text-base font-black tracking-tight leading-none bg-gradient-to-r from-violet-400 via-cyan-300 to-violet-400 bg-clip-text text-transparent">
              B.U.G
            </span>
            <span className="text-[8px] text-gray-500 tracking-[0.12em] uppercase leading-none mt-0.5 hidden sm:block">
              Biblio Universelle du Gaming
            </span>
          </span>
        </Link>

        {/* Desktop nav */}
        <div className="hidden sm:flex items-center gap-0.5 ml-3">
          {/* Accueil */}
          <Link
            href="/"
            onClick={clearSearch}
            className={`text-sm px-2.5 py-1.5 rounded-lg transition-all font-medium ${
              pathname === '/'
                ? 'text-white bg-white/8 border border-white/10'
                : 'text-gray-400 hover:text-white hover:bg-white/5'
            }`}
          >
            Accueil
          </Link>

          <span className="w-px h-4 bg-slate-700/60 mx-1" />

          {user && (
            <NavGroupDropdown
              group={collectionGroup}
              isActive={isCollectionActive}
              pathname={pathname}
            />
          )}

          <NavGroupDropdown
            group={discoveryGroup}
            isActive={isDiscoveryActive}
            pathname={pathname}
          />

          {user && (
            <NavGroupDropdown
              group={socialGroup}
              isActive={isSocialActive}
              pathname={pathname}
            />
          )}
        </div>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Theme picker */}
        <div className="hidden sm:block">
          <ThemePicker />
        </div>

        {/* Desktop auth */}
        <div className="hidden sm:flex items-center gap-1.5">
          {user ? (
            <>
              <Link
                href="/profile"
                className="flex items-center gap-2 text-sm text-gray-300 hover:text-white hover:bg-slate-700/60 px-2.5 py-1.5 rounded-lg transition-all"
              >
                <span className="w-5 h-5 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                  {user.username[0].toUpperCase()}
                </span>
                <span className="text-sm">@{user.username}</span>
              </Link>
              <button
                onClick={logout}
                className="text-sm text-gray-500 hover:text-red-400 hover:bg-red-900/20 px-2.5 py-1.5 rounded-lg transition-all"
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4">
                  <path d="M13 7l3 3m0 0l-3 3m3-3H8m0-6H5a2 2 0 00-2 2v10a2 2 0 002 2h3"/>
                </svg>
              </button>
            </>
          ) : (
            <>
              {pathname !== '/login' && (
                <Link href="/login"
                  className="text-sm text-gray-400 hover:text-white px-2.5 py-1.5 rounded-lg transition-all">
                  Connexion
                </Link>
              )}
              {pathname !== '/register' && (
                <Link href="/register"
                  className="text-sm text-white px-3.5 py-1.5 rounded-lg font-semibold transition-all"
                  style={{ background: 'linear-gradient(135deg, #7c3aed, #06b6d4)', boxShadow: '0 0 14px rgba(124,58,237,0.3)' }}>
                  S&apos;inscrire
                </Link>
              )}
            </>
          )}
        </div>

        {/* Mobile: avatar + hamburger */}
        <div className="flex sm:hidden items-center gap-2">
          {user && (
            <Link href="/profile"
              className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white">
              {user.username[0].toUpperCase()}
            </Link>
          )}
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Menu"
            className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-slate-700 transition-colors"
          >
            {menuOpen ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                <path d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* ── Mobile dropdown ── */}
      {menuOpen && (
        <div className="sm:hidden border-t border-slate-700/60 bg-slate-900/98 px-4 pb-4 pt-2 flex flex-col gap-0.5">
          <Link href="/" onClick={() => { setMenuOpen(false); clearSearch(); }}
            className={`text-sm px-3 py-2.5 rounded-lg transition-all flex items-center gap-2.5 ${
              pathname === '/' ? 'text-white bg-white/8' : 'text-gray-300 hover:text-white hover:bg-slate-700'
            }`}>
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 flex-shrink-0 text-gray-500">
              <path d="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z"/>
            </svg>
            <span>Accueil</span>
          </Link>

          {user && (
            <>
              <div className="h-px bg-slate-700/40 my-1.5 mx-1" />
              <p className="text-[10px] font-bold uppercase tracking-widest px-3 py-1" style={{ color: '#8b5cf6' }}>Collection</p>
              {collectionGroup.links.map((link) => (
                <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)}
                  className={`text-sm px-3 py-2.5 rounded-lg transition-all flex items-center gap-2.5 ${
                    pathname.startsWith(link.href) ? 'text-white bg-white/8' : 'text-gray-300 hover:text-white hover:bg-slate-700'
                  }`}>
                  <span className="text-base leading-none">{link.icon}</span>
                  <span className="flex-1">{link.label}</span>
                  {link.badge}
                </Link>
              ))}
            </>
          )}

          <div className="h-px bg-slate-700/40 my-1.5 mx-1" />
          <p className="text-[10px] font-bold uppercase tracking-widest px-3 py-1" style={{ color: '#f59e0b' }}>Découverte</p>
          {discoveryGroup.links.map((link) => (
            <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)}
              className={`text-sm px-3 py-2.5 rounded-lg transition-all flex items-center gap-2.5 ${
                pathname.startsWith(link.href) ? 'text-white bg-white/8' : 'text-gray-300 hover:text-white hover:bg-slate-700'
              }`}>
              <span className="text-base leading-none">{link.icon}</span>
              <span>{link.label}</span>
            </Link>
          ))}

          {user && (
            <>
              <div className="h-px bg-slate-700/40 my-1.5 mx-1" />
              <p className="text-[10px] font-bold uppercase tracking-widest px-3 py-1" style={{ color: '#06b6d4' }}>Social</p>
              {socialGroup.links.map((link) => (
                <Link key={link.href} href={link.href} onClick={() => setMenuOpen(false)}
                  className={`text-sm px-3 py-2.5 rounded-lg transition-all flex items-center gap-2.5 ${
                    pathname.startsWith(link.href) ? 'text-white bg-white/8' : 'text-gray-300 hover:text-white hover:bg-slate-700'
                  }`}>
                  <span className="text-base leading-none">{link.icon}</span>
                  <span>{link.label}</span>
                </Link>
              ))}
            </>
          )}

          <div className="h-px bg-slate-700/40 my-1.5 mx-1" />
          <p className="text-[10px] text-gray-600 uppercase tracking-wider px-3 py-1">Thème</p>
          <div className="grid grid-cols-2 gap-1">
            {THEMES.map((t) => {
              const isCurrent = typeof window !== 'undefined'
                ? (localStorage.getItem('gt_theme') ?? 'slate') === t.key
                : false;
              return (
                <button key={t.key}
                  onClick={() => {
                    const el = document.documentElement;
                    if (t.key === 'slate') el.removeAttribute('data-theme');
                    else el.setAttribute('data-theme', t.key);
                    try { localStorage.setItem('gt_theme', t.key); } catch { /* ignore */ }
                    setMenuOpen(false);
                  }}
                  className={`flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors ${
                    isCurrent ? 'bg-slate-700 text-white' : 'text-gray-400 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  <span>{t.emoji}</span>
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="h-px bg-slate-700/40 my-1.5 mx-1" />
          {user ? (
            <>
              <Link href="/profile" onClick={() => setMenuOpen(false)}
                className="text-sm text-gray-300 hover:text-white hover:bg-slate-700 px-3 py-2.5 rounded-lg transition-all flex items-center gap-2.5">
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-gray-500 flex-shrink-0">
                  <path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd"/>
                </svg>
                <span>@{user.username}</span>
              </Link>
              <button onClick={logout}
                className="text-left text-sm text-red-400 hover:text-white hover:bg-red-900/40 px-3 py-2.5 rounded-lg transition-all flex items-center gap-2.5">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-4 h-4 flex-shrink-0">
                  <path d="M13 7l3 3m0 0l-3 3m3-3H8m0-6H5a2 2 0 00-2 2v10a2 2 0 002 2h3"/>
                </svg>
                <span>Déconnexion</span>
              </button>
            </>
          ) : (
            <>
              <Link href="/login" onClick={() => setMenuOpen(false)}
                className="text-sm text-gray-300 hover:text-white hover:bg-slate-700 px-3 py-2.5 rounded-lg transition-all">
                Connexion
              </Link>
              <Link href="/register" onClick={() => setMenuOpen(false)}
                className="text-sm text-white px-3 py-2.5 rounded-lg font-semibold text-center transition-all"
                style={{ background: 'linear-gradient(135deg, #7c3aed, #06b6d4)' }}>
                S&apos;inscrire
              </Link>
            </>
          )}
        </div>
      )}
    </nav>
  );
}
