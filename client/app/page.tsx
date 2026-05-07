'use client';

import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { gamesApi, libraryApi, getUser, shortPlatforms } from '@/lib/api';
import { useStaggerReveal } from '@/hooks/useStaggerReveal';

// ─── Hook lazy rendering par IntersectionObserver ─────────────────────────────
// Chaque section n'est rendue que quand elle entre dans le viewport + 250px d'anticipation.
// Une fois rendue, elle ne se démonte plus (hasBeenVisible reste true).
function useLazySection(threshold = 0.01): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || visible) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setVisible(true); },
      { threshold, rootMargin: '250px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible, threshold]);

  return [ref, visible];
}

// ─── Autocomplete suggestion type ────────────────────────────────────────────
interface Suggestion { id: number; name: string; coverUrl: string | null; releaseYear: number | null }

// ─── Types ───────────────────────────────────────────────────────────────────

interface GameCard {
  id: number;
  name: string;
  category: number;
  releaseYear: number | null;
  releaseDate: string | null;
  releaseDateIso?: string | null;
  platforms: string;
  coverUrl: string | null;
  totalRating: number | null;
  isTba?: boolean;
  /** Section rétro où afficher ce jeu (taggé par le backend depuis la liste curée). */
  originConsole?: string;
}

interface SpotlightGame {
  id: number;
  name: string;
  coverUrl: string | null;
  screenshotUrl: string | null;
  summary: string | null;
  genres: string[];
  platforms: string;
  releaseYear: number | null;
  totalRating: number | null;
}

interface HomeData {
  spotlight:     SpotlightGame[];
  releases:      GameCard[];
  trending:      GameCard[];
  rpg:           GameCard[];
  action:        GameCard[];
  indie:         GameCard[];
  goty:          GameCard[];
  pvp:           GameCard[];
  freeToPlay:    GameCard[];
  retroNintendo: GameCard[];
  retroPS:       GameCard[];
  retroXbox:     GameCard[];
  retroSega:     GameCard[];
  retroOther:    GameCard[];
}

// ─── Status options for the tile picker ──────────────────────────────────────

const STATUS_OPTIONS = [
  { key: 'WISHLIST',       emoji: '🔖', label: 'Wishlist',  color: 'bg-purple-600' },
  { key: 'BACKLOG',        emoji: '📦', label: 'Backlog',   color: 'bg-slate-500'  },
  { key: 'PLAYING',        emoji: '🎮', label: 'En cours',  color: 'bg-blue-600'   },
  { key: 'COMPLETED',      emoji: '✅', label: 'Terminé',   color: 'bg-green-600'  },
  { key: 'DROPPED',        emoji: '❌', label: 'Abandonné', color: 'bg-red-600'    },
  { key: 'FULL_COMPLETED', emoji: '🏆', label: 'Platine',   color: 'bg-yellow-500' },
] as const;

// ─── Effets visuels par statut (glow + ring coloré) ──────────────────────────

const KNOWN_STATUSES = ['WISHLIST','BACKLOG','PLAYING','COMPLETED','DROPPED','FULL_COMPLETED'] as const;
type GameStatus = typeof KNOWN_STATUSES[number];

/** Retourne true si la valeur est un vrai statut bibliothèque (pas loading/err/ok) */
const isLibraryStatus = (s: string): s is GameStatus =>
  (KNOWN_STATUSES as readonly string[]).includes(s);

/** Glow ring de la carte selon le statut */
const STATUS_GLOW: Record<GameStatus, string> = {
  WISHLIST:       'ring-1 ring-violet-500/50',
  BACKLOG:        'ring-1 ring-slate-500/40',
  PLAYING:        'ring-2 ring-blue-500/70 shadow-[0_0_16px_rgba(59,130,246,0.4)]',
  COMPLETED:      'ring-2 ring-green-600/60 shadow-[0_0_14px_rgba(34,197,94,0.35)]',
  DROPPED:        'ring-1 ring-red-900/60',
  FULL_COMPLETED: 'ring-2 ring-amber-500/70 shadow-[0_0_22px_rgba(245,158,11,0.5)]',
};

/** Badge texte (sans emoji) en bas de carte selon le statut */
const STATUS_LABEL: Record<GameStatus, string> = {
  WISHLIST: 'Wishlist', BACKLOG: 'Backlog', PLAYING: 'En cours',
  COMPLETED: 'Terminé', DROPPED: 'Abandonné', FULL_COMPLETED: 'Platine',
};

/** Barre colorée sous le badge par statut */
const STATUS_BAR_COLOR: Record<GameStatus, string> = {
  WISHLIST:       'bg-violet-600',
  BACKLOG:        'bg-slate-500',
  PLAYING:        'bg-blue-600',
  COMPLETED:      'bg-green-600',
  DROPPED:        'bg-red-700',
  FULL_COMPLETED: 'bg-amber-500',
};

// ─── Platform badge colors ────────────────────────────────────────────────────

const PLATFORM_COLORS: Record<string, string> = {
  // PC
  PC: 'bg-blue-700', Mac: 'bg-gray-500', Linux: 'bg-orange-600',
  // PlayStation
  PS5: 'bg-blue-500', PS4: 'bg-blue-600', PS3: 'bg-blue-700',
  PS2: 'bg-indigo-600', PS1: 'bg-indigo-500', PSP: 'bg-cyan-700', Vita: 'bg-cyan-600',
  // Xbox
  'Series X': 'bg-green-700', 'Xbox One': 'bg-green-600', X360: 'bg-green-500', Xbox: 'bg-green-800',
  // Nintendo consoles
  'Switch 2': 'bg-rose-500', Switch: 'bg-red-600', 'Wii U': 'bg-sky-600', Wii: 'bg-sky-500',
  GCN: 'bg-violet-600', N64: 'bg-red-800', SNES: 'bg-violet-700', NES: 'bg-slate-600',
  // Nintendo portables
  N3DS: 'bg-red-400', '3DS': 'bg-red-500', DS: 'bg-red-400',
  GBA: 'bg-purple-600', GBC: 'bg-purple-500', GB: 'bg-purple-700', VBoy: 'bg-red-900',
  // Sega
  Dreamcast: 'bg-orange-600', Saturn: 'bg-gray-600', MD: 'bg-blue-800',
  '32X': 'bg-blue-900', GG: 'bg-slate-700', SCD: 'bg-slate-800', SMS: 'bg-slate-600',
  // Mobile / autre
  Android: 'bg-teal-600', iOS: 'bg-zinc-500', Arcade: 'bg-yellow-700', Stadia: 'bg-indigo-400',
};

// ─── Platform filter data ─────────────────────────────────────────────────────

const PLATFORM_GROUPS = [
  {
    id: 'PC', label: 'PC',
    igdbIds: [6, 14, 3],
    subs: [
      { label: 'Windows', igdbIds: [6] },
      { label: 'Mac',     igdbIds: [14] },
      { label: 'Linux',   igdbIds: [3] },
    ],
  },
  {
    id: 'PLAYSTATION', label: 'PlayStation',
    igdbIds: [167, 48, 9, 8, 7, 38, 46],
    subs: [
      { label: 'PS5',        igdbIds: [167] },
      { label: 'PS4',        igdbIds: [48] },
      { label: 'PS3',        igdbIds: [9] },
      { label: 'PS2 / PS1',  igdbIds: [8, 7] },
      { label: 'PSP / Vita', igdbIds: [38, 46] },
    ],
  },
  {
    id: 'XBOX', label: 'Xbox',
    igdbIds: [169, 49, 12, 11],
    subs: [
      { label: 'Series X|S', igdbIds: [169] },
      { label: 'Xbox One',   igdbIds: [49] },
      { label: 'Xbox 360',   igdbIds: [12] },
      { label: 'Xbox',       igdbIds: [11] },
    ],
  },
  {
    id: 'NINTENDO', label: 'Nintendo',
    igdbIds: [471, 130, 41, 5, 37, 20, 21, 4, 19, 18, 24, 22, 33],
    subs: [
      { label: 'Switch 2',        igdbIds: [471] },   // 471 = Nintendo Switch 2 (IGDB)
      { label: 'Switch',          igdbIds: [130] },
      { label: 'Wii / Wii U',    igdbIds: [5, 41] },
      { label: '3DS / DS',       igdbIds: [37, 20] },
      { label: 'GameCube / N64', igdbIds: [21, 4] },
      { label: 'SNES / NES',     igdbIds: [19, 18] },
      { label: 'Game Boy',       igdbIds: [24, 22, 33] },
    ],
  },
];

// ─── Platform filter — regex par ID IGDB ─────────────────────────────────────

const PLATFORM_ID_REGEX: Record<number, RegExp> = {
  6:   /pc \(microsoft windows\)|windows/i,
  14:  /\bmac\b/i,
  3:   /\blinux\b/i,
  167: /playstation\s*5/i,
  48:  /playstation\s*4/i,
  9:   /playstation\s*3/i,
  8:   /playstation\s*2/i,
  7:   /\bplaystation\b(?!\s*[2-5])/i,
  38:  /playstation\s*portable|psp/i,
  46:  /playstation\s*vita/i,
  169: /xbox\s*series/i,
  49:  /xbox\s*one/i,
  12:  /xbox\s*360/i,
  11:  /\bxbox\b(?!\s*(series|one|360))/i,
  471: /nintendo switch 2/i,
  130: /nintendo switch(?! 2)/i,
  41:  /wii\s*u/i,
  5:   /\bwii\b(?!\s*u)/i,
  37:  /nintendo\s*3ds/i,
  20:  /\bnintendo\s*ds\b/i,
  21:  /gamecube/i,
  4:   /nintendo\s*64|n64/i,
  19:  /super\s*nintendo|snes/i,
  18:  /nintendo\s*entertainment|nes/i,
  24:  /game\s*boy\s*advance|gba/i,
  22:  /game\s*boy\s*color|gbc/i,
  33:  /\bgame\s*boy\b(?!\s*(advance|color))/i,
};

function filterByPlatforms<T extends { platforms: string }>(
  items: T[],
  selectedIds: number[],
): T[] {
  if (!selectedIds.length) return items;
  return items.filter((g) =>
    selectedIds.some((id) => PLATFORM_ID_REGEX[id]?.test(g.platforms ?? '')),
  );
}

// ─── Tri par date ────────────────────────────────────────────────────────────

type SortKey = 'relevance' | 'newest' | 'oldest';

function sortResults<T extends { releaseYear: number | null }>(items: T[], key: SortKey): T[] {
  if (key === 'relevance') return items;
  return [...items].sort((a, b) => {
    const ay = a.releaseYear ?? 0;
    const by = b.releaseYear ?? 0;
    return key === 'newest' ? by - ay : ay - by;
  });
}

// ─── Platform Icons ───────────────────────────────────────────────────────────

function PCFallback() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-7 h-7">
      <rect x="2" y="3" width="20" height="13" rx="2"/>
      <path d="M8 21h8M12 16v5"/>
    </svg>
  );
}
function PSFallback() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="w-7 h-7">
      <path d="M9 2v17.5l3 .9V6.3s-.1-1 .8-1.2c.9-.2 1.4.4 1.4 1.4v3.3c2.3.3 4 1.2 4 3.5s-1.7 3.7-4 3.3v-2.1c1.4.3 2-.2 2-1.2s-.8-1.4-2-1.7v-.9H9V2z"/>
    </svg>
  );
}
function XboxFallback() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-7 h-7">
      <circle cx="12" cy="12" r="9.5"/>
      <path d="M6 7.5c1.5 2 3.5 4.5 6 7 2.5-2.5 4.5-5 6-7M7.5 18c1.5-2 2.7-3.7 4.5-6 1.8 2.3 3 4 4.5 6"/>
    </svg>
  );
}
function NintendoFallback() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="w-7 h-7">
      <rect x="2.5" y="7" width="19" height="10" rx="5"/>
      <circle cx="7.5" cy="12" r="2.2" fill="currentColor" stroke="none"/>
      <circle cx="16.5" cy="12" r="2.2" fill="currentColor" stroke="none"/>
    </svg>
  );
}

function PlatformIcon({ id, fallback }: { id: string; fallback: ReactNode }) {
  const [idx, setIdx] = useState(0);
  const base = id.toLowerCase();
  const srcs = [
    `/platforms/${base}.svg`,
    `/platforms/${base}.png`,
    `/platforms/${base}.webp`,
  ];
  if (idx >= srcs.length) return <>{fallback}</>;
  return (
    <Image
      src={srcs[idx]}
      width={28} height={28}
      alt={id}
      unoptimized
      className="w-7 h-7 object-contain brightness-0 invert"
      onError={() => setIdx((i) => i + 1)}
    />
  );
}

const PLATFORM_FALLBACKS: Record<string, ReactNode> = {
  PC: <PCFallback />, PLAYSTATION: <PSFallback />, XBOX: <XboxFallback />, NINTENDO: <NintendoFallback />,
};

const PLATFORM_ACCENT: Record<string, string> = {
  PC: 'text-blue-400 border-blue-500 bg-blue-500/10',
  PLAYSTATION: 'text-blue-300 border-blue-400 bg-blue-500/10',
  XBOX: 'text-green-400 border-green-500 bg-green-500/10',
  NINTENDO: 'text-red-400 border-red-500 bg-red-500/10',
};

// ─── Couleur du score selon la note ──────────────────────────────────────────

function ratingColor(rating: number): string {
  if (rating >= 90) return 'text-cyan-300';
  if (rating >= 80) return 'text-green-400';
  if (rating >= 70) return 'text-yellow-400';
  return 'text-red-400';
}

// ─── PlatformBar ──────────────────────────────────────────────────────────────

interface PlatformGroup { id: string; label: string; igdbIds: number[]; subs: { label: string; igdbIds: number[] }[] }

function PlatformBar({ selectedIds, onSelect }: {
  selectedIds: number[];
  onSelect: (ids: number[]) => void;
}) {
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const isGroupActive = (group: PlatformGroup) =>
    group.igdbIds.some((id) => selectedIds.includes(id));

  const toggleGroup = (group: PlatformGroup) => {
    if (openGroup === group.id) {
      setOpenGroup(null);
    } else {
      setOpenGroup(group.id);
    }
  };

  const selectBrand = (group: PlatformGroup) => {
    const allIds = [...group.igdbIds];
    const already = allIds.some((id) => selectedIds.includes(id));
    if (already) {
      onSelect(selectedIds.filter((id) => !allIds.includes(id)));
    } else {
      onSelect([...new Set([...selectedIds, ...allIds])]);
    }
    setOpenGroup(null);
  };

  const selectSub = (subIds: readonly number[]) => {
    const alreadyAll = subIds.every((id) => selectedIds.includes(id));
    if (alreadyAll) {
      onSelect(selectedIds.filter((id) => !subIds.includes(id)));
    } else {
      onSelect([...new Set([...selectedIds, ...subIds])]);
    }
  };

  const clearAll = () => { onSelect([]); setOpenGroup(null); };

  return (
    <div ref={barRef} className="flex items-center gap-2 flex-wrap justify-center">
      {PLATFORM_GROUPS.map((group) => {
        const active = isGroupActive(group);
        const isOpen = openGroup === group.id;
        const accent = PLATFORM_ACCENT[group.id];

        return (
          <div key={group.id} className="relative">
            <div className={`flex items-center rounded-xl border transition-all duration-150 overflow-hidden ${active ? accent : 'border-slate-600 text-slate-300 hover:border-slate-400 hover:text-white'}`}>
              <button
                onClick={() => selectBrand(group)}
                className="flex flex-col items-center justify-center gap-1 px-3 py-2 hover:bg-white/5 transition-colors"
                title={`Toutes les plateformes ${group.label}`}
              >
                <PlatformIcon id={group.id} fallback={PLATFORM_FALLBACKS[group.id]} />
                <span className="text-[10px] font-semibold leading-none">{group.label}</span>
              </button>
              <button
                onClick={() => toggleGroup(group)}
                className={`px-1.5 py-3 border-l transition-colors hover:bg-white/5 ${active ? 'border-current' : 'border-slate-600'}`}
                title="Choisir une console"
              >
                <svg className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M1 1l4 4 4-4"/>
                </svg>
              </button>
            </div>

            {isOpen && (
              <div className="absolute top-full left-0 mt-1.5 z-50 bg-slate-800 border border-slate-600 rounded-xl shadow-2xl min-w-[160px] py-1 overflow-hidden">
                <button
                  onClick={() => selectBrand(group)}
                  className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-700 transition-colors flex items-center justify-between ${
                    group.igdbIds.some((id) => selectedIds.includes(id)) ? 'text-white font-semibold' : 'text-gray-300'
                  }`}
                >
                  Toutes plateformes
                  {group.igdbIds.every((id) => selectedIds.includes(id)) && (
                    <span className="text-xs text-green-400">✓</span>
                  )}
                </button>
                <div className="h-px bg-slate-700 mx-2 my-1"/>
                {group.subs.map((sub) => {
                  const subActive = sub.igdbIds.every((id) => selectedIds.includes(id));
                  return (
                    <button
                      key={sub.label}
                      onClick={() => { selectSub(sub.igdbIds); setOpenGroup(null); }}
                      className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-700 transition-colors flex items-center justify-between ${
                        subActive ? 'text-white font-semibold' : 'text-gray-300'
                      }`}
                    >
                      {sub.label}
                      {subActive && <span className="text-xs text-green-400">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {selectedIds.length > 0 && (
        <button
          onClick={clearAll}
          className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-white border border-slate-600 hover:border-slate-500 px-3 py-1.5 rounded-xl transition-colors"
        >
          <span>Tout effacer</span>
          <span className="text-base leading-none">✕</span>
        </button>
      )}
    </div>
  );
}

// ─── Spotlight ────────────────────────────────────────────────────────────────

function Spotlight({ games, onAdd, addStatuses }: {
  games: SpotlightGame[];
  onAdd: (g: any) => void;
  addStatuses: Record<number, string>;
}) {
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const goTo = useCallback((idx: number) => {
    setActive(idx);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setActive((i) => (i + 1) % games.length), 6000);
  }, [games.length]);

  useEffect(() => {
    if (!games.length) return;
    timer.current = setTimeout(() => setActive((i) => (i + 1) % games.length), 6000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [games.length, active]);

  if (!games.length) return null;
  const g = games[active];
  const status = addStatuses[g.id];
  const inLib = isLibraryStatus(status) || status === 'ok';

  return (
    <div className="relative w-full h-[400px] md:h-[460px] overflow-hidden">
      {/* Screenshot fond */}
      <div className="absolute inset-0">
        {g.screenshotUrl && (
          <Image key={g.id} src={g.screenshotUrl} alt="" fill className="object-cover" priority />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#080d17] via-[#080d17]/80 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080d17] via-transparent to-[#080d17]/50" />
        {/* Subtle violet vignette for gaming mood */}
        <div className="absolute inset-0 bg-gradient-to-br from-violet-950/20 via-transparent to-cyan-950/10" />
      </div>

      {/* Contenu */}
      <div className="relative h-full max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-6 sm:gap-8">
        {g.coverUrl && (
          <Link href={`/games/${g.id}`} className="flex-shrink-0 hidden sm:block">
            <Image
              src={g.coverUrl}
              alt={g.name}
              width={128}
              height={176}
              className="object-cover rounded-xl shadow-2xl border border-white/10 hover:scale-105 transition-transform"
            />
          </Link>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap gap-1.5 mb-2 sm:mb-3">
            {g.genres.slice(0, 3).map((genre) => (
              <span key={genre} className="text-[11px] sm:text-xs backdrop-blur text-violet-300 px-2 sm:px-2.5 py-0.5 rounded-full border border-violet-500/30 bg-violet-600/10">
                {genre}
              </span>
            ))}
          </div>

          <Link href={`/games/${g.id}`}>
            <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white leading-tight mb-2 hover:text-violet-300 transition-colors line-clamp-2">
              {g.name}
            </h2>
          </Link>

          {g.summary && (
            <p className="text-gray-300 text-xs sm:text-sm leading-relaxed mb-3 sm:mb-4 line-clamp-2 max-w-xl">{g.summary}</p>
          )}

          <div className="flex flex-wrap items-center gap-3 sm:gap-4 mb-4 sm:mb-5 text-xs sm:text-sm text-gray-400">
            {g.releaseYear && <span>📅 {g.releaseYear}</span>}
            {g.totalRating != null && (
              <span><span className="text-yellow-400 font-bold">{g.totalRating}</span>/100</span>
            )}
            {g.platforms && (
              <span className="text-gray-500 text-[11px]">{shortPlatforms(g.platforms).join(' · ')}</span>
            )}
          </div>

          <div className="flex gap-2 sm:gap-3">
            <Link href={`/games/${g.id}`}
              className="text-white font-bold px-4 sm:px-6 py-2 sm:py-2.5 rounded-xl text-sm transition-all hover:brightness-110"
              style={{ background: 'linear-gradient(135deg,#7c3aed,#06b6d4)', boxShadow: '0 0 20px rgba(124,58,237,0.4)' }}
            >
              Voir le jeu
            </Link>
            <button
              onClick={() => onAdd({ id: g.id, name: g.name, coverUrl: g.coverUrl, platforms: g.platforms })}
              disabled={status === 'loading'}
              className={`group/btn relative backdrop-blur border font-bold px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl text-sm transition-all disabled:opacity-50 overflow-hidden ${
                inLib
                  ? 'bg-green-600/70 hover:bg-red-700/80 border-green-500/50 hover:border-red-500/50 text-white'
                  : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
              }`}
            >
              {status === 'loading'
                ? '…'
                : inLib
                  ? <><span className="group-hover/btn:hidden">✓ Ma liste</span><span className="hidden group-hover/btn:inline">✕ Retirer</span></>
                  : '+ Ma liste'}
            </button>
          </div>
        </div>
      </div>

      {/* Dots */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
        {games.map((_, i) => (
          <button key={i} onClick={() => goTo(i)}
            className={`rounded-full transition-all duration-300 ${i === active ? 'w-6 h-2 bg-violet-400' : 'w-2 h-2 bg-white/25 hover:bg-white/50'}`}
          />
        ))}
      </div>
    </div>
  );
}

// ─── GameTile ─────────────────────────────────────────────────────────────────

function GameTile({ game, onAdd, addStatus, showDate, isHot }: {
  game: GameCard;
  onAdd: (g: GameCard, status?: string) => void;
  addStatus: string;
  showDate?: boolean;
  isHot?: boolean;
}) {
  const [showPicker, setShowPicker] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  // Ferme le picker au clic extérieur
  useEffect(() => {
    if (!showPicker) return;
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setShowPicker(false);
    };
    const t = setTimeout(() => document.addEventListener('mousedown', handler), 50);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', handler); };
  }, [showPicker]);

  const coverSrc = game.coverUrl
    ? (game.coverUrl.startsWith('http') ? game.coverUrl : `https:${game.coverUrl}`)
    : null;
  const plats = game.platforms ? shortPlatforms(game.platforms) : [];
  const inLib = isLibraryStatus(addStatus) || addStatus === 'ok';
  const libStatus = isLibraryStatus(addStatus) ? addStatus : null;

  return (
    <div className="flex-shrink-0 w-36 group game-tile">
      <div className="relative">
        <Link href={`/games/${game.id}`}
          className={`block relative aspect-[3/4] bg-slate-800 rounded-xl overflow-hidden border-0 transition-shadow duration-300 shadow-lg ${
            libStatus
              ? `${STATUS_GLOW[libStatus]}`
              : 'shadow-black/30'
          } ${addStatus === 'DROPPED' ? 'grayscale-[0.35]' : ''}`}
        >
          {coverSrc
            ? <Image src={coverSrc} alt={game.name} fill className="object-cover" sizes="144px" />
            : <div className="w-full h-full flex items-center justify-center text-gray-600 text-3xl bg-slate-900">👾</div>
          }

          {/* Barre statut colorée en bas — visible seulement si dans la biblio */}
          {libStatus && (
            <div className={`absolute bottom-0 left-0 right-0 ${STATUS_BAR_COLOR[libStatus]} text-white text-[8px] font-bold py-1 text-center tracking-wide`}>
              {STATUS_LABEL[libStatus]}
            </div>
          )}

          {/* Badge tendance (seulement si pas dans la biblio) */}
          {isHot && !inLib && (
            <div className="absolute top-2 left-2 bg-orange-500/90 backdrop-blur text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md">
              🔥
            </div>
          )}

          {/* Note IGDB — colorée selon le score */}
          {game.totalRating != null && (
            <div className={`absolute top-2 right-2 bg-black/70 text-[10px] font-bold px-1.5 py-0.5 rounded ${ratingColor(game.totalRating)}`}>
              {game.totalRating}
            </div>
          )}

          {/* Shimmer doré pour FULL_COMPLETED */}
          {libStatus === 'FULL_COMPLETED' && (
            <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl">
              <div className="shimmer-gold absolute inset-0" />
            </div>
          )}

          {/* Pulse ring pour PLAYING */}
          {libStatus === 'PLAYING' && (
            <div className="absolute inset-0 rounded-xl pointer-events-none playing-ring" />
          )}

          {/* Overlay hover */}
          <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-end p-2 gap-1">
            {addStatus === 'loading' ? (
              <div className="w-full text-center text-xs text-gray-300 py-2">…</div>
            ) : inLib ? (
              <>
                <button
                  onClick={(e) => { e.preventDefault(); onAdd(game); }}
                  className="w-full text-xs font-bold py-1.5 rounded-lg bg-slate-700/90 hover:bg-red-700 text-white transition-colors backdrop-blur"
                >
                  ✓ Dans ma liste
                </button>
                <p className="text-[9px] text-gray-400">Cliquer pour retirer</p>
              </>
            ) : showPicker ? (
              /* Status picker grid */
              <div ref={pickerRef} className="grid grid-cols-2 gap-1 w-full" onClick={(e) => e.preventDefault()}>
                {STATUS_OPTIONS.map((s) => (
                  <button
                    key={s.key}
                    onClick={(e) => { e.preventDefault(); onAdd(game, s.key); setShowPicker(false); }}
                    className={`${s.color} text-white text-[9px] font-bold py-1.5 px-1 rounded-lg truncate hover:brightness-110 transition-all`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            ) : (
              <button
                onClick={(e) => { e.preventDefault(); setShowPicker(true); }}
                className="w-full text-xs font-bold py-1.5 rounded-lg text-white transition-all flex items-center justify-center gap-1.5 hover:brightness-110"
                style={{ background: 'linear-gradient(135deg,#7c3aed,#06b6d4)' }}
              >
                <span>＋ Ajouter</span>
                <svg viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-2.5 h-2.5 flex-shrink-0">
                  <path d="M1 1l4 4 4-4"/>
                </svg>
              </button>
            )}
            {addStatus === 'err' && !inLib && (
              <p className="text-[9px] text-red-400">Erreur, réessaie</p>
            )}
          </div>
        </Link>
      </div>

      <div className="mt-2 px-0.5">
        {plats.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-1">
            {plats.map((p) => (
              <span key={p} className={`text-[8px] font-bold px-1.5 py-0.5 rounded text-white ${PLATFORM_COLORS[p] ?? 'bg-slate-600'}`}>
                {p}
              </span>
            ))}
          </div>
        )}
        <Link href={`/games/${game.id}`}>
          <p className="text-xs font-semibold leading-tight text-gray-200 hover:text-violet-300 transition-colors line-clamp-2" title={game.name}>
            {game.name}
          </p>
        </Link>
        {showDate && game.releaseDate ? (
          <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full text-white" style={{ background: 'linear-gradient(135deg,#7c3aed,#06b6d4)' }}>
            {game.releaseDate}
          </span>
        ) : game.releaseYear ? (
          <p className="text-[10px] text-gray-500 mt-0.5">{game.releaseYear}</p>
        ) : null}
      </div>
    </div>
  );
}

// ─── Section Sorties & À venir (timeline unifiée) ────────────────────────────

function proximityInfo(isoDate: string | null | undefined, isTba?: boolean): {
  label: string; pill: string; isPast: boolean; daysAway: number;
} {
  // Jeux annoncés sans date confirmée
  if (isTba || !isoDate) return {
    label: '✦ Très attendu',
    pill:  'bg-violet-600/60 text-violet-200 border border-violet-500/30',
    isPast: false, daysAway: 99999,
  };

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [y, m, d] = isoDate.split('-').map(Number);
  const release   = new Date(y, m - 1, d);
  const diff      = Math.round((release.getTime() - today.getTime()) / 86400000);

  if (diff === 0)           return { label: "Aujourd'hui", pill: 'bg-green-500 text-white',              isPast: false, daysAway: 0     };
  if (diff === 1)           return { label: 'Demain',       pill: 'bg-amber-400 text-black font-black',  isPast: false, daysAway: 1     };
  if (diff === -1)          return { label: 'Hier',         pill: 'bg-slate-500 text-gray-300',          isPast: true,  daysAway: 1     };
  if (diff > 1 && diff <= 7)  return { label: `Dans ${diff} j`,       pill: 'bg-amber-500 text-white',         isPast: false, daysAway: diff  };
  if (diff > 7 && diff <= 30) return { label: `Dans ${diff} j`,       pill: 'bg-orange-600/80 text-white',     isPast: false, daysAway: diff  };
  if (diff > 30) {
    const weeks  = Math.round(diff / 7);
    const months = Math.round(diff / 30);
    const label  = weeks < 8 ? `Dans ${weeks} sem.` : `Dans ${months} mois`;
    return { label, pill: 'bg-indigo-700/80 text-indigo-200', isPast: false, daysAway: diff };
  }
  // passé
  const abs = Math.abs(diff);
  if (abs <= 7)  return { label: `Il y a ${abs} j`,               pill: 'bg-slate-600 text-gray-300',  isPast: true, daysAway: abs };
  if (abs <= 30) return { label: `Il y a ${abs} j`,               pill: 'bg-slate-700 text-gray-400',  isPast: true, daysAway: abs };
  return               { label: `Il y a ${Math.round(abs/7)} sem.`, pill: 'bg-slate-800 text-gray-500', isPast: true, daysAway: abs };
}

function ReleaseTile({ game, onAdd, addStatus, faded }: {
  game: GameCard;
  onAdd: (g: GameCard, status?: string) => void;
  addStatus: string;
  faded?: boolean;
}) {
  const [showPicker, setShowPicker] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showPicker) return;
    const handler = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setShowPicker(false);
    };
    const t = setTimeout(() => document.addEventListener('mousedown', handler), 50);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', handler); };
  }, [showPicker]);

  const coverSrc = game.coverUrl
    ? (game.coverUrl.startsWith('http') ? game.coverUrl : `https:${game.coverUrl}`)
    : null;
  const plats  = game.platforms ? shortPlatforms(game.platforms) : [];
  const inLib  = isLibraryStatus(addStatus) || addStatus === 'ok';
  const { label, pill, isPast } = proximityInfo(game.releaseDateIso, game.isTba);

  return (
    <div className={`flex-shrink-0 w-36 group transition-opacity ${faded ? 'opacity-60 hover:opacity-100' : ''}`}>
      <div className="relative">
        <Link href={`/games/${game.id}`}
          className={`block relative aspect-[3/4] bg-slate-800 rounded-xl overflow-hidden border transition-all duration-200 shadow-lg ${
            inLib
              ? 'border-green-600 group-hover:border-green-400'
              : isPast
                ? 'border-slate-700 group-hover:border-slate-500'
                : 'border-slate-700 group-hover:border-amber-500/70 group-hover:shadow-amber-600/20 group-hover:shadow-lg group-hover:-translate-y-0.5'
          }`}
        >
          {coverSrc
            ? <Image src={coverSrc} alt={game.name} fill className="object-cover" sizes="144px" />
            : <div className="w-full h-full flex items-center justify-center text-3xl bg-slate-900">📅</div>
          }

          {inLib && (
            <div className="absolute top-2 left-2 bg-green-600/90 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md">✓ Ma liste</div>
          )}
          {game.totalRating != null && (
            <div className={`absolute top-2 right-2 bg-black/70 text-[10px] font-bold px-1.5 py-0.5 rounded ${ratingColor(game.totalRating)}`}>
              {game.totalRating}
            </div>
          )}

          {/* Overlay hover */}
          <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-end p-2 gap-1">
            {addStatus === 'loading' ? (
              <div className="w-full text-center text-xs text-gray-300 py-2">…</div>
            ) : inLib ? (
              <button onClick={(e) => { e.preventDefault(); onAdd(game); }}
                className="w-full text-xs font-bold py-1.5 rounded-lg bg-green-700 hover:bg-red-700 text-white transition-colors">
                ✓ Dans ma liste
              </button>
            ) : showPicker ? (
              <div ref={pickerRef} className="grid grid-cols-2 gap-1 w-full" onClick={(e) => e.preventDefault()}>
                {STATUS_OPTIONS.map((s) => (
                  <button key={s.key}
                    onClick={(e) => { e.preventDefault(); onAdd(game, s.key); setShowPicker(false); }}
                    className={`${s.color} text-white text-[9px] font-bold py-1.5 px-1 rounded-lg truncate hover:brightness-110`}>
                    {s.emoji} {s.label}
                  </button>
                ))}
              </div>
            ) : (
              <button onClick={(e) => { e.preventDefault(); setShowPicker(true); }}
                className="w-full text-xs font-bold py-1.5 rounded-lg text-white flex items-center justify-center gap-1 hover:brightness-110"
                style={{ background: isPast ? 'linear-gradient(135deg,#475569,#334155)' : 'linear-gradient(135deg,#f59e0b,#ef4444)' }}>
                {isPast ? '＋ Ajouter' : '🔔 Wishlister'}
                <svg viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-2.5 h-2.5 flex-shrink-0">
                  <path d="M1 1l4 4 4-4"/>
                </svg>
              </button>
            )}
          </div>
        </Link>
      </div>

      <div className="mt-2 px-0.5">
        {plats.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-1">
            {plats.slice(0, 3).map((p) => (
              <span key={p} className={`text-[8px] font-bold px-1.5 py-0.5 rounded text-white ${PLATFORM_COLORS[p] ?? 'bg-slate-600'}`}>{p}</span>
            ))}
          </div>
        )}
        <Link href={`/games/${game.id}`}>
          <p className={`text-xs font-semibold leading-tight line-clamp-2 transition-colors ${isPast ? 'text-gray-400 hover:text-gray-200' : 'text-gray-200 hover:text-amber-300'}`} title={game.name}>
            {game.name}
          </p>
        </Link>
        {label ? (
          <span className={`inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${pill}`}>{label}</span>
        ) : game.releaseDate ? (
          <p className="text-[10px] text-gray-500 mt-0.5">{game.releaseDate}</p>
        ) : null}
      </div>
    </div>
  );
}

function ReleasesSection({ games, onAdd, addStatuses }: {
  games: GameCard[];
  onAdd: (g: GameCard, status?: string) => void;
  addStatuses: Record<number, string>;
}) {
  const scrollRef  = useRef<HTMLDivElement>(null);
  const todayRef   = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<'all' | 'past' | 'future' | 'tba'>('all');

  // games triés chronologiquement par le backend (oldest past → recent past → future → TBA)
  const todayStr    = new Date().toISOString().split('T')[0];
  const pastGames   = games.filter((g) => !g.isTba && g.releaseDateIso && g.releaseDateIso < todayStr);
  const todayGames  = games.filter((g) => !g.isTba && g.releaseDateIso === todayStr);
  const futureGames = games.filter((g) => !g.isTba && (!g.releaseDateIso || g.releaseDateIso > todayStr));
  const tbaGames    = games.filter((g) => g.isTba);

  // Filtre "Sortis" : on inverse (plus récent en premier) pour ne pas commencer par les vieux
  const pastForDisplay = filter === 'past' ? [...pastGames].reverse() : pastGames;

  // Auto-scroll : positionne TODAY au bord gauche → l'avenir remplit l'écran
  // En filtre "Sortis" : scroll au début (= jeux les plus récents après inversion)
  useEffect(() => {
    const t = setTimeout(() => {
      if (filter === 'all' && todayRef.current && scrollRef.current) {
        scrollRef.current.scrollLeft = Math.max(0, todayRef.current.offsetLeft - 16);
      } else if (filter !== 'all' && scrollRef.current) {
        scrollRef.current.scrollLeft = 0;
      }
    }, 150);
    return () => clearTimeout(t);
  }, [filter, games.length]);

  const scroll = (dir: 'left' | 'right') =>
    scrollRef.current?.scrollBy({ left: dir === 'left' ? -620 : 620, behavior: 'smooth' });

  if (!games.length) return null;

  const pills = [
    { key: 'all',    label: 'Tout',        count: games.length },
    { key: 'past',   label: 'Sortis',      count: pastGames.length + todayGames.length },
    { key: 'future', label: 'À venir',     count: futureGames.length },
    { key: 'tba',    label: '✦ Très attendus', count: tbaGames.length },
  ] as const;

  const [sectionRef, inView] = useLazySection();

  return (
    <section ref={sectionRef} className="mb-6 sm:mb-8">
      {/* En-tête */}
      <div className="flex items-center justify-between px-4 sm:px-6 pb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-sm sm:text-base font-bold flex items-center gap-2 text-white">
            <span className="hidden sm:block w-[3px] h-[18px] rounded-full flex-shrink-0"
              style={{ background: 'linear-gradient(to bottom,#f59e0b,#a855f7)' }} />
            Sorties &amp; À venir
          </h2>
          <div className="flex gap-1">
            {pills.map(({ key, label, count }) => (
              <button key={key} onClick={() => setFilter(key)}
                className={`text-[10px] font-bold px-2.5 py-1 rounded-full border transition-all ${
                  filter === key
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                    : 'border-slate-700 text-gray-500 hover:text-gray-300 hover:border-slate-500'
                }`}>
                {label} <span className="opacity-60">{count}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-1.5">
          <button onClick={() => scroll('left')}
            className="w-7 h-7 flex items-center justify-center rounded-full bg-slate-700 hover:bg-amber-600/20 hover:text-amber-300 text-gray-300 text-lg transition-all border border-slate-600 hover:border-amber-500/30">‹</button>
          <button onClick={() => scroll('right')}
            className="w-7 h-7 flex items-center justify-center rounded-full bg-slate-700 hover:bg-amber-600/20 hover:text-amber-300 text-gray-300 text-lg transition-all border border-slate-600 hover:border-amber-500/30">›</button>
        </div>
      </div>

      {/* Timeline horizontale */}
      {inView ? (
        <div ref={scrollRef} className="tile-row flex gap-3 sm:gap-4 overflow-x-auto px-4 sm:px-6 hide-scrollbar">

          {/* ── Passé ── */}
          {(filter === 'all' || filter === 'past') && pastForDisplay.map((g) => (
            <ReleaseTile key={g.id} game={g} onAdd={onAdd} addStatus={addStatuses[g.id] || ''} faded />
          ))}

          {/* ── Diviseur AUJOURD'HUI ── */}
          {filter === 'all' && (
            <div ref={todayRef} className="flex-shrink-0 flex items-stretch mx-1">
              <div className="flex flex-col items-center gap-1 py-2 self-stretch">
                <div className="flex-1 w-px" style={{ background: 'linear-gradient(to bottom, transparent, #22c55e80)' }} />
                <div className="flex-shrink-0 px-2 py-5 rounded-full text-[7px] font-black text-green-400 uppercase tracking-[0.2em] border border-green-500/30 bg-green-500/10"
                  style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                  Aujourd'hui
                </div>
                <div className="flex-1 w-px" style={{ background: 'linear-gradient(to top, transparent, #22c55e80)' }} />
              </div>
            </div>
          )}

          {/* ── Aujourd'hui ── */}
          {(filter === 'all' || filter === 'future') && todayGames.map((g) => (
            <ReleaseTile key={g.id} game={g} onAdd={onAdd} addStatus={addStatuses[g.id] || ''} />
          ))}

          {/* ── À venir (dates confirmées) ── */}
          {(filter === 'all' || filter === 'future') && futureGames.map((g) => (
            <ReleaseTile key={g.id} game={g} onAdd={onAdd} addStatus={addStatuses[g.id] || ''} />
          ))}

          {/* ── Séparateur "Très attendus" ── */}
          {(filter === 'all' || filter === 'tba') && tbaGames.length > 0 && (
            <div className="flex-shrink-0 flex items-stretch mx-2">
              <div className="flex flex-col items-center gap-1 py-2 self-stretch">
                <div className="flex-1 w-px" style={{ background: 'linear-gradient(to bottom, transparent, #a855f780)' }} />
                <div className="flex-shrink-0 px-2 py-5 rounded-full text-[7px] font-black text-violet-400 uppercase tracking-[0.15em] border border-violet-500/30 bg-violet-500/10"
                  style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>
                  Très attendus
                </div>
                <div className="flex-1 w-px" style={{ background: 'linear-gradient(to top, transparent, #a855f780)' }} />
              </div>
            </div>
          )}

          {/* ── TBA — annonces majeures sans date ── */}
          {(filter === 'all' || filter === 'tba') && tbaGames.map((g) => (
            <ReleaseTile key={g.id} game={g} onAdd={onAdd} addStatus={addStatuses[g.id] || ''} />
          ))}

          {/* Message si filtre vide */}
          {filter === 'past'   && pastGames.length === 0 && todayGames.length === 0 && (
            <div className="flex-shrink-0 flex items-center justify-center w-48 h-[192px] text-gray-600 text-sm text-center px-4">
              Aucune sortie récente
            </div>
          )}
          {filter === 'future' && futureGames.length === 0 && todayGames.length === 0 && (
            <div className="flex-shrink-0 flex items-center justify-center w-48 h-[192px] text-gray-600 text-sm text-center px-4">
              Aucune sortie à venir
            </div>
          )}
          {filter === 'tba' && tbaGames.length === 0 && (
            <div className="flex-shrink-0 flex items-center justify-center w-48 h-[192px] text-gray-600 text-sm text-center px-4">
              Aucune annonce disponible
            </div>
          )}
        </div>
      ) : (
        <div className="flex gap-3 overflow-hidden px-4 sm:px-6 pb-1" style={{ height: SECTION_PLACEHOLDER_H }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex-shrink-0 w-36 h-[192px] bg-slate-800/60 rounded-xl skeleton" />
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Section scrollable avec "Voir plus" ─────────────────────────────────────

const SECTION_INITIAL = 20;
const SECTION_STEP    = 20;

// Hauteur estimée d'une section (header ~40px + cartes ~200px + padding)
const SECTION_PLACEHOLDER_H = 260;

function Section({ title, games, onAdd, addStatuses, badge, showAll = false, showDate = false, forYou = false, sectionId, hotCount = 0 }: {
  title: string;
  games: GameCard[];
  onAdd: (g: GameCard, status?: string) => void;
  addStatuses: Record<number, string>;
  badge?: string;
  showAll?: boolean;
  showDate?: boolean;
  forYou?: boolean;
  sectionId?: string;
  hotCount?: number;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(SECTION_INITIAL);
  const [sectionRef, inView] = useLazySection();

  useEffect(() => { setVisible(SECTION_INITIAL); }, [games.length]);

  // Stagger reveal : anime les tiles encore invisibles (opacity=0) dès qu'elles sont dans le DOM
  useEffect(() => {
    if (!inView || !scrollRef.current) return;
    // Ne cible que les tiles pas encore animées (opacity inline = 0 ou pas encore settée)
    const tiles = Array.from(scrollRef.current.querySelectorAll<HTMLElement>('.game-tile, .game-tile-lib'))
      .filter((el) => !el.dataset.animated);
    if (tiles.length === 0) return;
    tiles.forEach((el) => { el.dataset.animated = '1'; });
    import('animejs').then(({ animate, stagger }) => {
      animate(tiles, {
        opacity : [0, 1],
        y       : [14, 0],
        duration: 480,
        ease    : 'outExpo',
        delay   : stagger(45),
      });
    });
  }); // pas de deps — tourne à chaque render pour attraper les nouvelles tiles

  const scroll = (dir: 'left' | 'right') =>
    scrollRef.current?.scrollBy({ left: dir === 'left' ? -620 : 620, behavior: 'smooth' });

  if (!games.length) return null;

  const shown     = showAll ? games : games.slice(0, visible);
  const hasMore   = !showAll && visible < games.length;
  const remaining = games.length - visible;

  // Styles "Pour toi" : section encadrée avec fond violet subtil
  const sectionClass = forYou
    ? 'mb-6 sm:mb-8 mx-4 sm:mx-6 rounded-2xl overflow-hidden'
    : 'mb-6 sm:mb-8';
  const sectionStyle = forYou
    ? { background: 'rgba(124,58,237,0.07)', border: '1px solid rgba(124,58,237,0.22)', boxShadow: '0 0 24px rgba(124,58,237,0.08)' }
    : undefined;
  const headerClass = forYou ? 'px-4 sm:px-6 pt-4 pb-3' : 'px-4 sm:px-6 pb-3';
  const rowClass    = forYou ? 'px-4 sm:px-6' : 'px-4 sm:px-6';

  return (
    <section ref={sectionRef} id={sectionId} className={sectionClass} style={sectionStyle}>
      {/* Header toujours visible — ancre pour le scroll */}
      <div className={`flex items-center justify-between ${headerClass}`}>
        <h2 className="text-sm sm:text-base font-bold flex items-center gap-2"
          style={forYou ? { background: 'linear-gradient(90deg,#a78bfa,#67e8f9)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' } : { color: '#fff' }}>
          <span className="hidden sm:block rounded-full flex-shrink-0"
            style={{ width: '3px', height: '18px', background: forYou ? 'linear-gradient(to bottom,#a78bfa,#67e8f9)' : 'linear-gradient(to bottom,#7c3aed,#06b6d4)' }} />
          {title}
          {forYou && (
            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
              style={{ background: 'linear-gradient(135deg,#7c3aed,#06b6d4)', color: '#fff', WebkitTextFillColor: '#fff' }}>
              ✦ Pour toi
            </span>
          )}
          {badge === 'STEAM' && (
            <span className="text-[10px] font-bold bg-[#1b2838] border border-[#4c6b8a] text-[#c6d4df] px-2 py-0.5 rounded" style={{ WebkitTextFillColor: '#c6d4df' }}>
              STEAM
            </span>
          )}
          {badge === 'HYPE' && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded border border-orange-500/40 text-orange-300 bg-orange-500/10" style={{ WebkitTextFillColor: '#fdba74' }}>
              🔥 IGDB
            </span>
          )}
          {badge === 'HOT' && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded border border-red-500/40 text-red-300 bg-red-500/10" style={{ WebkitTextFillColor: '#fca5a5' }}>
              ↑ HOT
            </span>
          )}
          <span className="text-xs font-normal" style={{ color: '#6b7280', WebkitTextFillColor: '#6b7280' }}>
            {inView ? `${shown.length}${hasMore ? `/${games.length}` : ''}` : `${games.length}`}
          </span>
        </h2>
        <div className="flex gap-1.5">
          <button onClick={() => scroll('left')}  className="w-7 h-7 flex items-center justify-center rounded-full bg-slate-700 hover:bg-violet-600/30 hover:text-violet-300 text-gray-300 text-lg transition-all border border-slate-600 hover:border-violet-500/40">‹</button>
          <button onClick={() => scroll('right')} className="w-7 h-7 flex items-center justify-center rounded-full bg-slate-700 hover:bg-violet-600/30 hover:text-violet-300 text-gray-300 text-lg transition-all border border-slate-600 hover:border-violet-500/40">›</button>
        </div>
      </div>

      {/* Cartes — lazy : skeleton tant que hors vue, vraies cartes après */}
      {inView ? (
        <div ref={scrollRef} className={`tile-row flex gap-3 overflow-x-auto ${rowClass} hide-scrollbar section-tiles`}>
          {shown.map((g, idx) => (
            <GameTile key={g.id} game={g} onAdd={onAdd} addStatus={addStatuses[g.id] || ''} showDate={showDate} isHot={idx < hotCount} />
          ))}
          {hasMore && (
            <div className="flex-shrink-0 w-36 flex items-center justify-center">
              <button
                onClick={() => setVisible((v) => Math.min(v + SECTION_STEP, games.length))}
                className="flex flex-col items-center justify-center gap-2 w-full h-[192px] bg-slate-800/60 hover:bg-violet-600/10 border border-slate-600 hover:border-violet-500/40 rounded-xl transition-all text-gray-400 hover:text-violet-300 group"
              >
                <span className="text-2xl font-bold group-hover:scale-110 transition-transform">+</span>
                <span className="text-xs font-semibold text-center leading-tight px-2">{Math.min(SECTION_STEP, remaining)} de plus</span>
                <span className="text-[10px] text-gray-600">{remaining} restants</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Skeleton placeholder — maintient la hauteur de scroll */
        <div className={`flex gap-3 overflow-hidden px-4 sm:px-6 pb-1`} style={{ height: SECTION_PLACEHOLDER_H }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex-shrink-0 w-36 h-[192px] bg-slate-800/60 rounded-xl skeleton" />
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Zone Rétro : composants et constantes ───────────────────────────────────

// Vérifie si un jeu est dispo sur une console via matching exact par plateforme
// (split sur la virgule pour éviter que "PlayStation" matche "PlayStation 2", etc.)
const hasConsole = (game: GameCard, keywords: string[]) => {
  const plats = game.platforms.split(',').map((p) => p.trim().toLowerCase());
  return keywords.some((kw) => plats.includes(kw.toLowerCase()));
};

// Groupes de consoles par marque
// Affichage : du plus récent au plus ancien (mis en valeur)
// Matching : on parcourt en ORDRE INVERSE (plus ancien d'abord) → chaque jeu va sur sa
// console d'ORIGINE et non sur la console moderne qui le rétrocompatibilise (Virtual Console).
// Ex : Super Mario Bros. (NES) ne va plus dans Wii U juste parce qu'il est sur Wii U eShop.
// Keywords = noms IGDB EXACTS (case-insensitive exact match dans hasConsole).
const RETRO_GROUPS = {
  nintendo: [
    // Salon (affichage récent → ancien)
    { label: 'Wii U',                     keywords: ['Wii U'],                       division: 'salon' as const },
    { label: 'Wii',                       keywords: ['Wii'],                          division: 'salon' as const },
    { label: 'GameCube',                  keywords: ['Nintendo GameCube'],            division: 'salon' as const },
    { label: 'Nintendo 64',               keywords: ['Nintendo 64'],                  division: 'salon' as const },
    { label: 'Super Nintendo (SNES)',     keywords: ['Super Nintendo Entertainment System', 'Super Famicom'], division: 'salon' as const },
    { label: 'NES',                       keywords: ['Nintendo Entertainment System', 'Family Computer'], division: 'salon' as const },
    // Portable (récent → ancien)
    { label: 'Nintendo 3DS',              keywords: ['Nintendo 3DS', 'New Nintendo 3DS'], division: 'portable' as const },
    { label: 'Nintendo DS',               keywords: ['Nintendo DS'],                  division: 'portable' as const },
    { label: 'Game Boy Advance',          keywords: ['Game Boy Advance'],             division: 'portable' as const },
    { label: 'Game Boy / Color',          keywords: ['Game Boy', 'Game Boy Color'],   division: 'portable' as const },
  ],
  playstation: [
    { label: 'PlayStation 3',             keywords: ['PlayStation 3'],                division: 'salon' as const },
    { label: 'PlayStation 2',             keywords: ['PlayStation 2'],                division: 'salon' as const },
    { label: 'PlayStation 1',             keywords: ['PlayStation'],                  division: 'salon' as const },
    { label: 'PS Vita',                   keywords: ['PlayStation Vita'],             division: 'portable' as const },
    { label: 'PSP',                       keywords: ['PlayStation Portable'],         division: 'portable' as const },
  ],
  xbox: [
    { label: 'Xbox 360',                  keywords: ['Xbox 360'],                     division: null },
    { label: 'Xbox',                      keywords: ['Xbox'],                         division: null },
  ],
  sega: [
    { label: 'Dreamcast',                 keywords: ['Dreamcast'],                    division: null },
    { label: 'Saturn',                    keywords: ['Sega Saturn'],                  division: null },
    { label: 'Mega Drive / Genesis',      keywords: ['Sega Mega Drive/Genesis'],      division: null },
  ],
  other: [
    { label: 'Arcade',                    keywords: ['Arcade'],                       division: null },
    { label: 'PC Rétro (DOS)',            keywords: ['DOS'],                          division: null },
    { label: 'Atari',                     keywords: ['Atari 2600', 'Atari 5200', 'Atari 7800', 'Atari ST'], division: null },
  ],
} as const;

// Identités visuelles par marque — couleurs officielles + ambiance graphique
const BRAND_CONFIG = {
  nintendo:    { color: '#e60012', accent: '#ff4757', glow: 'rgba(230,0,18,0.18)',  bg: 'rgba(230,0,18,0.05)',   border: 'rgba(230,0,18,0.22)', label: 'Nintendo',       tagline: 'Salon & portable' },
  playstation: { color: '#0070d1', accent: '#5ac8fa', glow: 'rgba(0,112,209,0.18)', bg: 'rgba(0,112,209,0.05)',  border: 'rgba(0,112,209,0.22)', label: 'PlayStation',    tagline: 'Salon & portable' },
  xbox:        { color: '#107c10', accent: '#9bf00b', glow: 'rgba(16,124,16,0.18)', bg: 'rgba(16,124,16,0.05)',  border: 'rgba(16,124,16,0.22)', label: 'Xbox',           tagline: 'Xbox & Xbox 360' },
  sega:        { color: '#0084ff', accent: '#ffb800', glow: 'rgba(0,132,255,0.18)', bg: 'rgba(0,132,255,0.05)',  border: 'rgba(0,132,255,0.22)', label: 'SEGA',           tagline: 'Mega Drive · Saturn · Dreamcast' },
  other:       { color: '#b45309', accent: '#f59e0b', glow: 'rgba(180,83,9,0.18)',  bg: 'rgba(180,83,9,0.05)',   border: 'rgba(180,83,9,0.22)', label: 'Arcade & PC Rétro', tagline: 'Bornes & ordinateurs vintage' },
} as const;

function ConsoleSection({ label, games, onAdd, addStatuses, accent }: {
  label: string;
  games: GameCard[];
  onAdd: (g: GameCard, status?: string) => void;
  addStatuses: Record<number, string>;
  accent: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  if (!games.length) return null;
  const scroll = (dir: 'left' | 'right') =>
    ref.current?.scrollBy({ left: dir === 'left' ? -620 : 620, behavior: 'smooth' });

  return (
    <div className="mb-4">
      <div className="flex items-center justify-between px-4 sm:px-6 mb-2">
        <h3 className="text-xs font-semibold flex items-center gap-2 uppercase tracking-widest">
          <span className="w-3 h-px" style={{ background: accent, opacity: 0.6 }} />
          <span style={{ color: accent }}>{label}</span>
          <span className="text-gray-500 normal-case tracking-normal">{games.length}</span>
        </h3>
        <div className="flex gap-1">
          <button onClick={() => scroll('left')}  className="w-6 h-6 flex items-center justify-center rounded-full bg-slate-700/60 hover:bg-slate-600 text-gray-400 text-base transition-all">‹</button>
          <button onClick={() => scroll('right')} className="w-6 h-6 flex items-center justify-center rounded-full bg-slate-700/60 hover:bg-slate-600 text-gray-400 text-base transition-all">›</button>
        </div>
      </div>
      <div ref={ref} className="tile-row flex gap-3 overflow-x-auto px-4 sm:px-6 hide-scrollbar">
        {games.slice(0, 30).map((g) => (
          <GameTile key={g.id} game={g} onAdd={onAdd} addStatus={addStatuses[g.id] || ''} />
        ))}
      </div>
    </div>
  );
}

function RetroGroup({ brand, allGames, onAdd, addStatuses }: {
  brand: keyof typeof RETRO_GROUPS;
  allGames: GameCard[];
  onAdd: (g: GameCard, status?: string) => void;
  addStatuses: Record<number, string>;
}) {
  const cfg      = BRAND_CONFIG[brand];
  const groups   = RETRO_GROUPS[brand] as unknown as readonly { label: string; keywords: string[]; division: 'salon' | 'portable' | null }[];
  type Section = { label: string; games: GameCard[]; division: 'salon' | 'portable' | null };

  // Le backend a déjà taggé chaque jeu avec `originConsole` (= label de sa console
  // d'origine d'après la liste curée). On groupe directement par ce tag : fini les
  // heuristiques platforms-based qui plaçaient Captain Toad sur 3DS via Virtual Console.
  // Fallback platforms-based pour les éventuels jeux non taggés (sécurité).
  const sections: Section[] = groups
    .map(({ label, division, keywords }) => ({
      label,
      division,
      games: allGames.filter((g) => {
        if (g.originConsole) return g.originConsole === label;
        return hasConsole(g, keywords); // fallback si tag manquant
      }),
    }))
    .filter((s) => s.games.length > 0);

  if (!sections.length) return null;
  const total = new Set(sections.flatMap((s) => s.games.map((g) => g.id))).size;

  // Regroupe les sous-sections par division (salon / portable / null)
  const salonSections    = sections.filter((s) => s.division === 'salon');
  const portableSections = sections.filter((s) => s.division === 'portable');
  const flatSections     = sections.filter((s) => s.division === null);

  const DivisionHeader = ({ label, icon }: { label: string; icon: string }) => (
    <div className="flex items-center gap-2 px-5 sm:px-6 mt-3 mb-1">
      <span className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: cfg.accent }}>
        {icon} {label}
      </span>
      <span className="flex-1 h-px" style={{ background: `linear-gradient(to right, ${cfg.border}, transparent)` }} />
    </div>
  );

  return (
    <div className="mb-6 rounded-2xl overflow-hidden relative"
      style={{ background: cfg.bg, border: `1px solid ${cfg.border}`, boxShadow: `0 4px 28px ${cfg.glow}` }}>
      {/* Halo décoratif coin haut-droit (DA marque) */}
      <div className="absolute top-0 right-0 w-64 h-32 pointer-events-none opacity-40"
        style={{ background: `radial-gradient(ellipse at top right, ${cfg.glow}, transparent 70%)` }} />

      {/* Brand header */}
      <div className="relative flex items-center gap-3 px-5 py-4"
        style={{ borderBottom: `1px solid ${cfg.border}`, background: `linear-gradient(to right, ${cfg.bg}, transparent)` }}>
        <div className="w-1.5 h-9 rounded-full flex-shrink-0" style={{ background: cfg.color, boxShadow: `0 0 12px ${cfg.color}` }} />
        <div className="flex flex-col">
          <span className="text-lg font-extrabold tracking-tight" style={{ color: cfg.accent }}>{cfg.label}</span>
          <span className="text-[10px] text-gray-500 uppercase tracking-wider">{cfg.tagline} · {total} jeux</span>
        </div>
      </div>

      {/* Console sub-sections */}
      <div className="pt-2 pb-2 relative">
        {flatSections.length > 0 && (
          <div className="pt-2">
            {flatSections.map(({ label, games }) => (
              <ConsoleSection key={label} label={label} games={games} onAdd={onAdd} addStatuses={addStatuses} accent={cfg.accent} />
            ))}
          </div>
        )}
        {salonSections.length > 0 && (
          <>
            <DivisionHeader label="Consoles de salon" icon="🛋️" />
            {salonSections.map(({ label, games }) => (
              <ConsoleSection key={label} label={label} games={games} onAdd={onAdd} addStatuses={addStatuses} accent={cfg.accent} />
            ))}
          </>
        )}
        {portableSections.length > 0 && (
          <>
            <DivisionHeader label="Consoles portables" icon="🎒" />
            {portableSections.map(({ label, games }) => (
              <ConsoleSection key={label} label={label} games={games} onAdd={onAdd} addStatuses={addStatuses} accent={cfg.accent} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

const SEARCH_PAGE_SIZE = 100;

export default function Home() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GameCard[] | null>(null);
  /** Derniers résultats non-vides — affichés quand la recherche en cours renvoie 0 */
  const [lastGoodResults, setLastGoodResults] = useState<GameCard[]>([]);
  const [searchVisible, setSearchVisible] = useState(SEARCH_PAGE_SIZE);
  const [homeData, setHomeData] = useState<HomeData | null>(null);
  const [homeLoading, setHomeLoading] = useState(true);
  const [searchLoading, setSearchLoading] = useState(false);
  const [addStatuses, setAddStatuses] = useState<Record<number, string>>({});
  const [myGameIds, setMyGameIds] = useState<Record<number, { id: string; status: string }>>({});
  const [personalizedSections, setPersonalizedSections] = useState<{ title: string; games: GameCard[]; genreId: number }[] | null>(null);
  const [selectedPlatformIds, setSelectedPlatformIds] = useState<number[]>([]);
  const [sortBy,              setSortBy]              = useState<SortKey>('relevance');
  const debounceRef    = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Autocomplete ──
  const [suggestions,     setSuggestions]    = useState<Suggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestionPos,   setSuggestionPos]  = useState<{ top: number; left: number; width: number } | null>(null);
  const suggestDebounce  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchWrapperRef = useRef<HTMLDivElement>(null);
  const suggestionRef    = useRef<HTMLDivElement>(null);

  /** Mémorise la position de la barre de recherche pour le dropdown fixed */
  const updateSuggestionPos = useCallback(() => {
    if (searchWrapperRef.current) {
      const r = searchWrapperRef.current.getBoundingClientRect();
      setSuggestionPos({ top: r.bottom + 6, left: r.left, width: r.width });
    }
  }, []);

  // Restore last search from sessionStorage on mount
  useEffect(() => {
    try {
      const savedQuery   = sessionStorage.getItem('search_query');
      const savedResults = sessionStorage.getItem('search_results');
      if (savedQuery && savedResults) {
        const parsed = JSON.parse(savedResults) as GameCard[];
        setQuery(savedQuery);
        setSearchResults(parsed);
        setLastGoodResults(parsed);
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    gamesApi.getHomeData()
      .then(setHomeData)
      .catch(console.error)
      .finally(() => setHomeLoading(false));
  }, []);

  // Charger IDs bibliothèque si connecté
  useEffect(() => {
    if (!getUser()) return;
    libraryApi.getMyGameIds().then((ids) => {
      setMyGameIds(ids as unknown as Record<number, { id: string; status: string }>);
      const pre: Record<number, string> = {};
      // Stocker le vrai statut pour les effets visuels par statut
      Object.entries(ids).forEach(([k, v]) => { pre[Number(k)] = (v as any).status ?? 'in_lib'; });
      setAddStatuses((s) => ({ ...pre, ...s }));
    }).catch(() => {});
  }, []);

  // Charger sections personnalisées si connecté
  useEffect(() => {
    if (!getUser()) { setPersonalizedSections([]); return; }
    gamesApi.getForYou()
      .then((sections) => setPersonalizedSections(sections))
      .catch(() => setPersonalizedSections([]));
  }, []);

  const doSearch = useCallback(async (q: string, platformIds: number[]) => {
    // Requiert soit du texte, soit des IDs de plateforme
    if (!q.trim() && !platformIds.length) { setSearchResults(null); return; }
    setSearchLoading(true);
    setSearchVisible(SEARCH_PAGE_SIZE);
    try {
      const results = await gamesApi.search(q.trim(), platformIds);
      setSearchResults(results);
      // Ne met à jour les "derniers bons résultats" que si la recherche a retourné quelque chose
      if (results.length > 0) {
        setLastGoodResults(results);
        // Persist search state so navigating back restores results
        try {
          sessionStorage.setItem('search_query', q.trim());
          sessionStorage.setItem('search_results', JSON.stringify(results));
        } catch { /* ignore quota errors */ }
      }
    }
    catch { /* silencieux */ }
    finally { setSearchLoading(false); }
  }, []);

  // Ferme l'autocomplete au clic extérieur (hors input ET hors dropdown fixed)
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const inSearch   = searchWrapperRef.current?.contains(e.target as Node);
      const inDropdown = suggestionRef.current?.contains(e.target as Node);
      if (!inSearch && !inDropdown) setShowSuggestions(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Réinitialise la recherche quand l'utilisateur clique sur "Accueil" depuis la NavBar
  useEffect(() => {
    const handler = () => {
      setQuery('');
      setSearchResults(null);
      setLastGoodResults([]);
      setSuggestions([]);
      setShowSuggestions(false);
      setSelectedPlatformIds([]);
      setSortBy('relevance');
      try {
        sessionStorage.removeItem('search_query');
        sessionStorage.removeItem('search_results');
      } catch { /* ignore */ }
    };
    window.addEventListener('gt:clear-search', handler);
    return () => window.removeEventListener('gt:clear-search', handler);
  }, []);

  const handleQueryChange = (val: string) => {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (suggestDebounce.current) clearTimeout(suggestDebounce.current);

    if (!val.trim()) {
      setSearchResults(null);
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    setSearchLoading(true);
    debounceRef.current = setTimeout(() => doSearch(val, selectedPlatformIds), 400);

    // Autocomplete — plus rapide (250ms), indépendant
    if (val.trim().length >= 2) {
      suggestDebounce.current = setTimeout(async () => {
        try {
          const res = await gamesApi.suggest(val.trim());
          setSuggestions(res);
          if (res.length > 0) { updateSuggestionPos(); setShowSuggestions(true); }
          else setShowSuggestions(false);
        } catch { /* silencieux */ }
      }, 250);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceRef.current) clearTimeout(debounceRef.current);

    // ── Easter egg detection ──────────────────────────────────────────────────
    const normalized = query.trim().toLowerCase();
    if (normalized) {
      // Codes reconnus (même liste que EASTER_EGG_DEFS côté backend)
      const EGG_CODES = [
        // Codes classiques
        'konami', 'bug', '42', 'iddqd', 'idkfa', 'noclip', 'matrix',
        'hello world', 'sudo', 'zelda', 'creeper', 'portal', 'skyrim', 'gta', 'gametracker',
        // Jeux cultes
        'mario', 'sonic', 'pokemon', 'tetris', 'pacman', 'doom', 'half-life',
        'diablo', 'dark souls', 'elden ring', 'witcher', 'fallout', 'god of war',
        'bioshock', 'persona', 'final fantasy', 'undertale', 'hollow knight',
        'stardew', 'animal crossing', 'overwatch', 'among us', 'fortnite',
        // Gaming culture
        'backlog', 'speedrun', 'rage quit', 'gg', 'dlc', 'coffee', 'noob',
      ];
      if (EGG_CODES.includes(normalized)) {
        window.dispatchEvent(new CustomEvent('gt:easter-egg', { detail: { code: normalized } }));
        // On laisse quand même la recherche continuer normalement
      }
    }

    doSearch(query, selectedPlatformIds);
  };

  const handlePlatformChange = (ids: number[]) => {
    setSelectedPlatformIds(ids);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    // Toujours déclencher la recherche (query vide = top jeux pour cette console)
    doSearch(query, ids);
  };

  /** Ajoute (avec statut choisi) ou retire un jeu selon s'il est déjà dans la bibliothèque */
  const addToLibrary = async (game: any, status?: string) => {
    if (!getUser()) { router.push('/login'); return; }

    const entry = myGameIds[game.id];
    const entryId = entry?.id;

    if (entryId) {
      // Déjà dans la liste → retirer
      if (!confirm(`Retirer "${game.name}" de ta liste ?`)) return;
      const prevStatus = addStatuses[game.id];
      setAddStatuses((s) => ({ ...s, [game.id]: 'loading' }));
      try {
        await libraryApi.removeEntry(entryId);
        setMyGameIds((m) => { const n = { ...m }; delete n[game.id]; return n; });
        setAddStatuses((s) => ({ ...s, [game.id]: '' }));
      } catch {
        setAddStatuses((s) => ({ ...s, [game.id]: prevStatus }));
      }
    } else {
      // Pas encore dans la liste → ajouter avec le statut choisi (défaut WISHLIST)
      const chosenStatus = status || 'WISHLIST';
      setAddStatuses((s) => ({ ...s, [game.id]: 'loading' }));
      try {
        const result = await gamesApi.addToCollection(
          { id: game.id, name: game.name, coverUrl: game.coverUrl, platforms: game.platforms },
          chosenStatus,
        );
        setMyGameIds((m) => ({ ...m, [game.id]: { id: result.id, status: chosenStatus } }));
        // Stocker le vrai statut pour les effets visuels
        setAddStatuses((s) => ({ ...s, [game.id]: chosenStatus }));
      } catch {
        setAddStatuses((s) => ({ ...s, [game.id]: 'err' }));
      }
    }
  };

  // Résultats triés par date si demandé (client-side, sur les 200 résultats récupérés)
  const sortedResults = searchResults !== null ? sortResults(searchResults, sortBy) : null;

  return (
    <div className="min-h-screen">
      {/* Barre de recherche + navigation — sticky */}
      <div className="bg-slate-900/95 backdrop-blur border-b border-slate-700/60 px-4 sm:px-6 py-3 sticky top-[46px] z-40">
        <div className="max-w-5xl mx-auto space-y-2.5">
          <form onSubmit={(e) => { handleSearch(e); setShowSuggestions(false); }} className="flex gap-2">
            {/* Wrapper pour positionner le dropdown d'autocomplete */}
            <div ref={searchWrapperRef} className="flex-1 relative">
              <input
                type="text"
                placeholder="Chercher un jeu, un genre (rpg, fps, horreur…)"
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-violet-500 transition-colors text-sm"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                onFocus={() => { if (suggestions.length > 0) { updateSuggestionPos(); setShowSuggestions(true); } }}
                onKeyDown={(e) => { if (e.key === 'Escape') setShowSuggestions(false); }}
                autoComplete="off"
              />
            </div>

            <button type="submit" disabled={searchLoading}
              className="px-5 py-2.5 disabled:opacity-50 text-white font-bold rounded-xl transition-all text-sm flex-shrink-0"
              style={{ background: 'linear-gradient(135deg,#7c3aed,#06b6d4)', boxShadow: '0 0 14px rgba(124,58,237,0.3)' }}>
              {searchLoading ? '…' : '🔍'}
            </button>
            {(searchResults !== null || query || selectedPlatformIds.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSearchResults(null);
                  setSelectedPlatformIds([]);
                  setSuggestions([]);
                  setShowSuggestions(false);
                  try { sessionStorage.removeItem('search_query'); sessionStorage.removeItem('search_results'); } catch { /* ignore */ }
                }}
                className="px-3 py-2 bg-slate-700 hover:bg-slate-600 text-gray-300 rounded-xl transition-colors text-sm flex-shrink-0"
              >
                ✕
              </button>
            )}
          </form>

          <div className="flex items-center gap-2 flex-wrap">
            <PlatformBar selectedIds={selectedPlatformIds} onSelect={handlePlatformChange} />

            {/* Boutons ancre + tri — toujours à droite */}
            <div className="ml-auto flex items-center gap-1">
              {/* Zone Rétro */}
              <button
                type="button"
                onClick={() => document.getElementById('section-retro')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all text-amber-400/70 hover:text-amber-300 hover:bg-amber-500/10 border border-transparent hover:border-amber-500/20"
                title="Aller à la Zone Rétro"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5 flex-shrink-0">
                  <path d="M11 3a1 1 0 10-2 0v1a1 1 0 102 0V3zM6.293 5.293a1 1 0 011.414 0l.7.7a1 1 0 01-1.414 1.414l-.7-.7a1 1 0 010-1.414zM13.707 5.293a1 1 0 010 1.414l-.7.7a1 1 0 01-1.414-1.414l.7-.7a1 1 0 011.414 0zM17 9a1 1 0 100 2h-1a1 1 0 100-2h1zM5 9a1 1 0 100 2H4a1 1 0 100-2h1zM6.586 13.293a1 1 0 00-1.414 1.414l.7.7a1 1 0 001.414-1.414l-.7-.7zM14.114 14.007a1 1 0 01-1.414-1.414l.7-.7a1 1 0 011.414 1.414l-.7.7zM10 14a1 1 0 100 2 1 1 0 000-2zM6 10a4 4 0 118 0 4 4 0 01-8 0z"/>
                </svg>
                <span className="hidden sm:inline">Zone Rétro</span>
              </button>

              {/* Haut de page */}
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition-all text-gray-500 hover:text-white hover:bg-white/5 border border-transparent hover:border-white/10"
                title="Remonter en haut"
              >
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                  <path d="M10 15V5M5 10l5-5 5 5"/>
                </svg>
                <span className="hidden md:inline">Haut</span>
              </button>

              {/* Séparateur + tri (visible uniquement si résultats de recherche) */}
              {searchResults !== null && (
                <>
                  <span className="w-px h-3.5 bg-slate-700/80 mx-1" />
                  <span className="text-[10px] text-gray-600 uppercase tracking-wider select-none">Trier</span>
                  {([
                    { key: 'relevance', label: 'Pertinence' },
                    { key: 'newest',    label: '↓ Récent'   },
                    { key: 'oldest',    label: '↑ Ancien'   },
                  ] as { key: SortKey; label: string }[]).map((opt) => (
                    <button
                      key={opt.key}
                      onClick={() => setSortBy(opt.key)}
                      className={`text-xs px-2.5 py-1 rounded-lg font-medium transition-all border ${
                        sortBy === opt.key
                          ? 'bg-slate-600 border-slate-500 text-white'
                          : 'text-gray-500 hover:text-white hover:bg-slate-700 border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Résultats de recherche */}
      {sortedResults !== null ? (
        <div className="px-6 pt-6 pb-16 max-w-[1600px] mx-auto">
          <p className="text-gray-400 text-sm mb-5">
            {sortedResults.length} résultat{sortedResults.length !== 1 ? 's' : ''}
            {query
              ? <> pour <span className="text-white font-semibold">&ldquo;{query}&rdquo;</span></>
              : selectedPlatformIds.length
                ? <> — meilleurs jeux pour les consoles sélectionnées</>
                : null
            }
            {sortedResults.length > 0 && ` — ${Math.min(searchVisible, sortedResults.length)}/${sortedResults.length} affichés`}
          </p>

          {sortedResults.length === 0 ? (
            /* Aucun résultat */
            <div>
              <div className="flex items-center gap-2 mb-5 px-3 py-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-sm text-amber-300">
                <span>🔍</span>
                <span>Aucun résultat pour <strong>&ldquo;{query}&rdquo;</strong> — vérifie l&apos;orthographe, ou essaie un genre (rpg, fps…) ou une console (ds, ps2, switch…).</span>
              </div>
              {lastGoodResults.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-4 opacity-50">
                  {sortResults(lastGoodResults, sortBy).slice(0, searchVisible).map((g) => (
                    <GameTile key={g.id} game={g} onAdd={addToLibrary} addStatus={addStatuses[g.id] || ''} />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-4">
                {sortedResults.slice(0, searchVisible).map((g) => (
                  <GameTile key={g.id} game={g} onAdd={addToLibrary} addStatus={addStatuses[g.id] || ''} />
                ))}
              </div>

              {searchVisible < sortedResults.length ? (
                <div className="flex justify-center mt-8 gap-3">
                  <button
                    onClick={() => setSearchVisible((v) => Math.min(v + SEARCH_PAGE_SIZE, sortedResults.length))}
                    className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 hover:border-violet-500/50 text-white font-semibold px-8 py-3 rounded-xl transition-all shadow-lg"
                  >
                    <span className="text-lg">↓</span>
                    {Math.min(SEARCH_PAGE_SIZE, sortedResults.length - searchVisible)} de plus
                    <span className="text-xs text-gray-500 font-normal">
                      ({sortedResults.length - searchVisible} restants)
                    </span>
                  </button>
                  <button
                    onClick={() => setSearchVisible(sortedResults.length)}
                    className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 hover:border-violet-500/50 text-gray-300 hover:text-white font-semibold px-6 py-3 rounded-xl transition-all shadow-lg text-sm"
                  >
                    Tout afficher ({sortedResults.length})
                  </button>
                </div>
              ) : sortedResults.length > SEARCH_PAGE_SIZE ? (
                <p className="text-center text-gray-600 text-sm mt-8">
                  ✓ Tous les {sortedResults.length} résultats affichés
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : (
        /* Homepage */
        <>
          {homeLoading ? (
            <div className="flex items-center justify-center py-40">
              <div className="text-center">
                <p className="text-5xl mb-4 animate-pulse">🎮</p>
                <p className="text-gray-400">Chargement de la sélection…</p>
              </div>
            </div>
          ) : homeData ? (
            <>
              {/* Spotlight */}
              <Spotlight
                games={filterByPlatforms(homeData.spotlight, selectedPlatformIds)}
                onAdd={addToLibrary}
                addStatuses={addStatuses}
              />

              {/* Bannière filtre plateforme actif */}
              {selectedPlatformIds.length > 0 && (
                <div className="mx-6 mt-4 mb-2 px-4 py-2.5 bg-blue-500/10 border border-blue-500/30 rounded-xl text-sm text-blue-300 flex items-center gap-2">
                  <span>🔍</span>
                  <span>Affichage filtré — seuls les jeux disponibles sur les plateformes sélectionnées sont visibles.</span>
                  <button
                    onClick={() => setSelectedPlatformIds([])}
                    className="ml-auto text-xs text-blue-400 hover:text-white border border-blue-500/40 px-2 py-0.5 rounded-lg transition-colors"
                  >
                    Tout afficher
                  </button>
                </div>
              )}

              <div className="pt-4 pb-16">
                {/* Sections fixes — chronologiques, toujours en tête */}
                {/* Timeline unifiée : sorties récentes + aujourd'hui + à venir */}
                <ReleasesSection
                  games={filterByPlatforms(homeData.releases ?? [], selectedPlatformIds)}
                  onAdd={addToLibrary}
                  addStatuses={addStatuses}
                />
                {/* Tendances actuelles */}
                <Section title="Tendances actuelles" sectionId="section-trending" badge="HOT" games={filterByPlatforms(homeData.trending, selectedPlatformIds)} onAdd={addToLibrary} addStatuses={addStatuses} showAll={selectedPlatformIds.length > 0} hotCount={3} showDate />


                {/* Sections genre — personnalisées si connecté, sinon par défaut */}
                {(() => {
                  const fixedSections = (
                    <>
                      <Section title="GOTY & Chefs-d'œuvre" games={filterByPlatforms(homeData.goty,       selectedPlatformIds)} onAdd={addToLibrary} addStatuses={addStatuses} showAll={selectedPlatformIds.length > 0} />
                      <Section title="Compétitif & PvP"     games={filterByPlatforms(homeData.pvp,        selectedPlatformIds)} onAdd={addToLibrary} addStatuses={addStatuses} showAll={selectedPlatformIds.length > 0} />
                      <Section title="Free to Play"          games={filterByPlatforms(homeData.freeToPlay, selectedPlatformIds)} onAdd={addToLibrary} addStatuses={addStatuses} showAll={selectedPlatformIds.length > 0} />
                    </>
                  );

                  // Skeleton pendant le chargement (user connecté)
                  if (personalizedSections === null) {
                    return (
                      <>
                        <div className="space-y-8 px-4 sm:px-6 mb-8">
                          {[0, 1].map((i) => (
                            <div key={i} className="animate-pulse">
                              <div className="h-5 w-44 bg-slate-800 rounded mb-3" />
                              <div className="flex gap-3">
                                {[0, 1, 2, 3, 4, 5].map((j) => (
                                  <div key={j} className="flex-shrink-0 w-36 h-48 bg-slate-800 rounded-xl" />
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                        {fixedSections}
                      </>
                    );
                  }

                  // Sections vraiment personnalisées (2 max) + GOTY/PvP/FTP fixes
                  if (personalizedSections.length > 0) {
                    return (
                      <>
                        {personalizedSections.map((sec) => (
                          <Section
                            key={sec.genreId}
                            title={sec.title}
                            games={filterByPlatforms(sec.games, selectedPlatformIds)}
                            onAdd={addToLibrary}
                            addStatuses={addStatuses}
                            showAll={selectedPlatformIds.length > 0}
                            forYou
                          />
                        ))}
                        {fixedSections}
                      </>
                    );
                  }

                  // Sections par défaut (non connecté ou bibliothèque sans genres)
                  return (
                    <>
                      {[
                        { key: 'rpg',    title: 'RPG',              data: homeData.rpg    },
                        { key: 'action', title: 'Action & Shooter', data: homeData.action },
                        { key: 'indie',  title: 'Indé',             data: homeData.indie  },
                      ].map(({ key, title, data }) => (
                        <Section key={key} title={title} games={filterByPlatforms(data, selectedPlatformIds)} onAdd={addToLibrary} addStatuses={addStatuses} showAll={selectedPlatformIds.length > 0} />
                      ))}
                      {fixedSections}
                    </>
                  );
                })()}

                {/* ── Zone Rétro ── */}
                {(homeData.retroNintendo.length > 0 || homeData.retroPS.length > 0 || homeData.retroXbox.length > 0 || homeData.retroSega.length > 0 || homeData.retroOther.length > 0) && (
                  <div id="section-retro" className="px-4 sm:px-6 pt-6 pb-5">
                    <div className="flex items-center gap-4">
                      <div className="flex-1 h-px" style={{ background: 'linear-gradient(to right, transparent, rgba(180,83,9,0.4))' }} />
                      <div className="flex items-center gap-3 px-5 py-2.5 rounded-xl"
                        style={{ background: 'rgba(180,83,9,0.1)', border: '1px solid rgba(180,83,9,0.3)' }}>
                        <span className="text-xl">🕹️</span>
                        <div>
                          <p className="text-sm font-bold text-white leading-none">Zone Rétro</p>
                          <p className="text-[10px] text-gray-500 mt-0.5">Classiques par console</p>
                        </div>
                      </div>
                      <div className="flex-1 h-px" style={{ background: 'linear-gradient(to left, transparent, rgba(180,83,9,0.4))' }} />
                    </div>
                  </div>
                )}

                <div className="px-4 sm:px-6 space-y-4">
                  {homeData.retroNintendo.length > 0 && (
                    <RetroGroup brand="nintendo" allGames={homeData.retroNintendo} onAdd={addToLibrary} addStatuses={addStatuses} />
                  )}
                  {homeData.retroPS.length > 0 && (
                    <RetroGroup brand="playstation" allGames={homeData.retroPS} onAdd={addToLibrary} addStatuses={addStatuses} />
                  )}
                  {homeData.retroXbox.length > 0 && (
                    <RetroGroup brand="xbox" allGames={homeData.retroXbox} onAdd={addToLibrary} addStatuses={addStatuses} />
                  )}
                  {homeData.retroSega.length > 0 && (
                    <RetroGroup brand="sega" allGames={homeData.retroSega} onAdd={addToLibrary} addStatuses={addStatuses} />
                  )}
                  {homeData.retroOther.length > 0 && (
                    <RetroGroup brand="other" allGames={homeData.retroOther} onAdd={addToLibrary} addStatuses={addStatuses} />
                  )}
                </div>
              </div>

            </>
          ) : (
            <div className="text-center py-32 text-gray-500">
              <p>Impossible de charger la sélection.</p>
            </div>
          )}
        </>
      )}

      {/* ── Dropdown autocomplete en position fixed — échappe les stacking contexts ── */}
      {showSuggestions && suggestions.length > 0 && suggestionPos && (
        <div
          ref={suggestionRef}
          style={{
            position: 'fixed',
            top:   suggestionPos.top,
            left:  suggestionPos.left,
            width: suggestionPos.width,
            zIndex: 9999,
            boxShadow: '0 8px 32px rgba(0,0,0,0.6), 0 0 0 1px rgba(124,58,237,0.15)',
          }}
          className="bg-slate-800 border border-violet-500/20 rounded-xl overflow-hidden"
        >
          {suggestions.map((s) => {
            const src = s.coverUrl
              ? (s.coverUrl.startsWith('http') ? s.coverUrl : `https:${s.coverUrl}`)
              : null;
            return (
              <Link
                key={s.id}
                href={`/games/${s.id}`}
                onClick={() => { setShowSuggestions(false); setSuggestions([]); }}
                className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-700 transition-colors group"
              >
                <div className="flex-shrink-0 w-8 h-11 bg-slate-700 rounded-md overflow-hidden">
                  {src
                    ? <Image src={src} alt={s.name} width={32} height={44} className="object-cover w-full h-full" unoptimized />
                    : <div className="w-full h-full flex items-center justify-center text-gray-600 text-sm">👾</div>
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white group-hover:text-violet-300 truncate transition-colors">
                    {s.name}
                  </p>
                  {s.releaseYear && <p className="text-xs text-gray-500">{s.releaseYear}</p>}
                </div>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                  className="w-4 h-4 text-gray-600 group-hover:text-violet-400 flex-shrink-0 transition-colors">
                  <path d="M9 18l6-6-6-6"/>
                </svg>
              </Link>
            );
          })}
          <div className="px-3 py-2 border-t border-slate-700/60">
            <p className="text-[10px] text-gray-600">↵ Entrée pour rechercher tous les résultats</p>
          </div>
        </div>
      )}
    </div>
  );
}
