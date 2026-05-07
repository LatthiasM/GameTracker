'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { usersApi, getUser } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Badge {
  id: string;
  label: string;
  icon: string;
  desc: string;
  isSecret: boolean;
  earned: boolean;
  earnedAt: string | null;
}

interface PinnedBadge {
  id: string;
  label: string;
  icon: string;
  desc: string;
  isSecret: boolean;
  earnedAt: string | null;
}

// ─── Catégories de badges ─────────────────────────────────────────────────────

const CATEGORIES = [
  {
    id: 'all',
    label: 'Tous',
    icon: '🏆',
  },
  {
    id: 'library',
    label: 'Bibliothèque',
    icon: '📚',
    ids: [
      'first_game', 'library_10', 'library_50', 'library_100',
      'completer_1', 'completer_10', 'completer_25',
      'plat_1', 'plat_5',
      'time_24h', 'time_100h', 'time_500h',
      'dropper_5', 'fav_10',
    ],
  },
  {
    id: 'critic',
    label: 'Critique',
    icon: '⭐',
    ids: ['critic_1', 'critic_10', 'critic_50'],
  },
  {
    id: 'profile',
    label: 'Profil',
    icon: '🧑',
    ids: ['profile_avatar', 'profile_bio', 'profile_full'],
  },
  {
    id: 'level',
    label: 'Progression',
    icon: '🆙',
    ids: ['level_5', 'level_10', 'level_25'],
  },
  {
    id: 'secrets',
    label: 'Secrets',
    icon: '🔮',
    isSecret: true,
  },
] as const;

type CategoryId = 'all' | 'library' | 'critic' | 'profile' | 'level' | 'secrets';

const MAX_PINNED = 5;
const DEFAULT_ACCENT = '#7c3aed';

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function TrophiesPage() {
  const router = useRouter();
  const currentUser = getUser();
  const [badges, setBadges] = useState<Badge[]>([]);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<CategoryId>('all');
  const [pinning, setPinning] = useState(false);
  const [accent, setAccent] = useState(DEFAULT_ACCENT);

  useEffect(() => {
    if (!currentUser) { router.push('/login'); return; }

    Promise.all([
      usersApi.getProfile() as Promise<{ badges: Badge[]; pinnedBadges: PinnedBadge[]; accentColor: string | null }>,
    ]).then(([profile]) => {
      setBadges(profile.badges ?? []);
      setPinnedIds((profile.pinnedBadges ?? []).map((b) => b.id));
      setAccent(profile.accentColor || DEFAULT_ACCENT);
    }).catch(() => router.push('/login'))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line

  // ── Filtrage ──────────────────────────────────────────────────────────────

  const filteredBadges = (() => {
    const cat = CATEGORIES.find((c) => c.id === activeTab);
    if (!cat || cat.id === 'all') return badges;
    if ('isSecret' in cat && cat.isSecret) return badges.filter((b) => b.isSecret);
    if ('ids' in cat) return badges.filter((b) => (cat.ids as readonly string[]).includes(b.id));
    return badges;
  })();

  // ── Pin / Unpin ──────────────────────────────────────────────────────────

  const togglePin = useCallback(async (badgeId: string) => {
    if (pinning) return;
    const isCurrentlyPinned = pinnedIds.includes(badgeId);
    let next: string[];
    if (isCurrentlyPinned) {
      next = pinnedIds.filter((id) => id !== badgeId);
    } else {
      if (pinnedIds.length >= MAX_PINNED) return; // déjà au max
      next = [...pinnedIds, badgeId];
    }
    setPinnedIds(next);
    setPinning(true);
    try {
      await usersApi.updatePinnedBadges(next);
    } catch {
      setPinnedIds(pinnedIds); // rollback
    } finally {
      setPinning(false);
    }
  }, [pinnedIds, pinning]);

  // ── Stats globales ────────────────────────────────────────────────────────

  const earnedCount   = badges.filter((b) => !b.isSecret && b.earned).length;
  const totalRegular  = badges.filter((b) => !b.isSecret).length;
  const secretEarned  = badges.filter((b) => b.isSecret && b.earned).length;

  // ─────────────────────────────────────────────────────────────────────────

  if (loading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <p className="text-5xl animate-pulse">🏆</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      {/* ── Header ──────────────────────────────────────────────────────────── */}
      <div className="border-b border-slate-700/60"
        style={{ background: `linear-gradient(135deg, ${accent}22 0%, transparent 60%)` }}>
        <div className="max-w-5xl mx-auto px-6 py-8">
          <div className="flex items-center gap-3 mb-2">
            <Link href="/profile" className="text-gray-500 hover:text-gray-300 transition-colors text-sm">
              ← Profil
            </Link>
          </div>
          <div className="flex items-end justify-between flex-wrap gap-4">
            <div>
              <h1 className="text-3xl font-extrabold flex items-center gap-3">
                <span>🏆</span> Mes Trophées
              </h1>
              <p className="text-gray-400 text-sm mt-1">
                {earnedCount} / {totalRegular} badges débloqués
                {secretEarned > 0 && (
                  <span className="ml-2 font-semibold" style={{ color: '#a78bfa' }}>
                    · {secretEarned} secret{secretEarned > 1 ? 's' : ''}
                  </span>
                )}
              </p>
            </div>

            {/* Compteur badges épinglés */}
            <div className="flex items-center gap-2 text-sm px-4 py-2 rounded-xl border border-slate-700 bg-slate-800/60">
              <span className="text-lg">📌</span>
              <span className="text-gray-300 font-medium">{pinnedIds.length} / {MAX_PINNED}</span>
              <span className="text-gray-500">épinglés</span>
            </div>
          </div>

          {/* Barre de progression globale */}
          <div className="mt-5 h-2 bg-slate-700 rounded-full overflow-hidden max-w-sm">
            <div className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${totalRegular > 0 ? Math.round((earnedCount / totalRegular) * 100) : 0}%`,
                background: `linear-gradient(90deg, ${accent}, ${accent}cc)`,
                boxShadow: `0 0 8px ${accent}88`,
              }} />
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-6">
        {/* ── Vitrine épinglés ────────────────────────────────────────────── */}
        {pinnedIds.length > 0 && (
          <div className="mb-6 p-4 rounded-xl border border-slate-700/60 bg-slate-800/40">
            <p className="text-xs font-bold uppercase tracking-widest text-gray-500 mb-3">
              📌 Vitrine actuelle
            </p>
            <div className="flex gap-3 flex-wrap">
              {pinnedIds.map((id) => {
                const badge = badges.find((b) => b.id === id);
                if (!badge) return null;
                return (
                  <button key={id} onClick={() => togglePin(id)}
                    title="Cliquer pour désépingler"
                    className="flex flex-col items-center gap-1.5 px-3 py-2 rounded-xl border transition-all hover:opacity-80 group"
                    style={badge.isSecret
                      ? { borderColor: 'rgba(167,139,250,0.4)', background: 'rgba(167,139,250,0.08)' }
                      : { borderColor: `${accent}55`, background: `${accent}11` }}>
                    <span className="text-2xl leading-none"
                      style={badge.isSecret ? { filter: 'drop-shadow(0 0 6px rgba(167,139,250,0.6))' } : undefined}>
                      {badge.icon}
                    </span>
                    <span className="text-[10px] font-medium max-w-[64px] text-center leading-tight"
                      style={{ color: badge.isSecret ? '#c4b5fd' : '#d1d5db' }}>
                      {badge.label}
                    </span>
                    <span className="text-[9px] text-gray-600 group-hover:text-red-400 transition-colors">
                      ✕ retirer
                    </span>
                  </button>
                );
              })}
              {/* Slots vides */}
              {Array.from({ length: MAX_PINNED - pinnedIds.length }).map((_, i) => (
                <div key={`empty-${i}`}
                  className="flex flex-col items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-slate-700/50 w-[74px]">
                  <span className="text-2xl opacity-20">📌</span>
                  <span className="text-[10px] text-gray-700">libre</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Tabs catégories ─────────────────────────────────────────────── */}
        <div className="flex gap-2 flex-wrap mb-6">
          {CATEGORIES.map((cat) => {
            const count = cat.id === 'all'
              ? badges.filter((b) => b.earned).length
              : 'isSecret' in cat && cat.isSecret
                ? badges.filter((b) => b.isSecret && b.earned).length
                : 'ids' in cat
                  ? badges.filter((b) => (cat.ids as readonly string[]).includes(b.id) && b.earned).length
                  : 0;
            const total = cat.id === 'all'
              ? badges.filter((b) => !b.isSecret).length
              : 'isSecret' in cat && cat.isSecret
                ? badges.filter((b) => b.isSecret).length
                : 'ids' in cat
                  ? (cat.ids as readonly string[]).length
                  : 0;

            return (
              <button key={cat.id}
                onClick={() => setActiveTab(cat.id as CategoryId)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all border ${
                  activeTab === cat.id
                    ? 'border-violet-500 bg-violet-500/15 text-white'
                    : 'border-slate-700 bg-slate-800/60 text-gray-400 hover:text-gray-200 hover:border-slate-600'
                }`}>
                <span>{cat.icon}</span>
                <span>{cat.label}</span>
                {'isSecret' in cat && cat.isSecret
                  ? <span className="text-[10px] opacity-60">{count}</span>
                  : <span className="text-[10px] opacity-60">{count}/{total}</span>
                }
              </button>
            );
          })}
        </div>

        {/* ── Grille de badges ────────────────────────────────────────────── */}
        {activeTab === 'secrets' ? (
          <SecretsGrid
            badges={filteredBadges}
            pinnedIds={pinnedIds}
            onTogglePin={togglePin}
            maxPinned={MAX_PINNED}
            accent={accent}
          />
        ) : (
          <RegularGrid
            badges={filteredBadges}
            pinnedIds={pinnedIds}
            onTogglePin={togglePin}
            maxPinned={MAX_PINNED}
            accent={accent}
          />
        )}
      </div>
    </div>
  );
}

// ─── Grille badges normaux ────────────────────────────────────────────────────

function RegularGrid({
  badges,
  pinnedIds,
  onTogglePin,
  maxPinned,
  accent,
}: {
  badges: Badge[];
  pinnedIds: string[];
  onTogglePin: (id: string) => void;
  maxPinned: number;
  accent: string;
}) {
  if (badges.length === 0) return (
    <p className="text-gray-500 text-center py-12">Aucun badge dans cette catégorie.</p>
  );

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
      {badges.map((badge) => {
        const isPinned = pinnedIds.includes(badge.id);
        const canPin = badge.earned && (isPinned || pinnedIds.length < maxPinned);
        return (
          <BadgeCard
            key={badge.id}
            badge={badge}
            isPinned={isPinned}
            canPin={canPin}
            onTogglePin={onTogglePin}
            accent={accent}
          />
        );
      })}
    </div>
  );
}

// ─── Grille secrets ───────────────────────────────────────────────────────────

function SecretsGrid({
  badges,
  pinnedIds,
  onTogglePin,
  maxPinned,
  accent,
}: {
  badges: Badge[];
  pinnedIds: string[];
  onTogglePin: (id: string) => void;
  maxPinned: number;
  accent: string;
}) {
  const earned  = badges.filter((b) => b.earned);
  const locked  = badges.filter((b) => !b.earned);

  if (badges.length === 0) return (
    <p className="text-gray-500 text-center py-12">Aucun secret disponible.</p>
  );

  return (
    <div className="space-y-6">
      {earned.length > 0 && (
        <div>
          <p className="text-xs font-bold uppercase tracking-widest mb-3" style={{ color: '#a78bfa' }}>
            ✦ Débloqués — {earned.length}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {earned.map((badge) => {
              const isPinned = pinnedIds.includes(badge.id);
              const canPin = isPinned || pinnedIds.length < maxPinned;
              return (
                <SecretBadgeCard
                  key={badge.id}
                  badge={badge}
                  isPinned={isPinned}
                  canPin={canPin}
                  onTogglePin={onTogglePin}
                />
              );
            })}
          </div>
        </div>
      )}

      {locked.length > 0 && (
        <div>
          <p className="text-xs font-bold uppercase tracking-widest mb-3 text-gray-600">
            🔒 Mystères — {locked.length} à découvrir
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {locked.map((badge) => (
              <MysteryCard key={badge.id} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Carte badge normal ───────────────────────────────────────────────────────

function BadgeCard({
  badge,
  isPinned,
  canPin,
  onTogglePin,
  accent,
}: {
  badge: Badge;
  isPinned: boolean;
  canPin: boolean;
  onTogglePin: (id: string) => void;
  accent: string;
}) {
  return (
    <div className={`flex flex-col items-center gap-2.5 p-4 rounded-xl border transition-all select-none relative group ${
      badge.earned
        ? 'border-slate-600 bg-slate-800/80 hover:border-slate-500'
        : 'border-slate-700/40 bg-slate-800/30 opacity-45 grayscale'
    }`}>
      {/* Pin button */}
      {badge.earned && (
        <button
          onClick={() => onTogglePin(badge.id)}
          disabled={!canPin && !isPinned}
          title={isPinned ? 'Désépingler' : canPin ? 'Épingler à la vitrine' : 'Vitrine pleine (max 5)'}
          className={`absolute top-2 right-2 w-6 h-6 rounded-md flex items-center justify-center text-[11px] transition-all ${
            isPinned
              ? 'bg-violet-500/25 text-violet-400 border border-violet-500/40 hover:bg-red-500/20 hover:text-red-400 hover:border-red-500/40'
              : canPin
                ? 'opacity-0 group-hover:opacity-100 bg-slate-700 text-gray-500 hover:bg-violet-500/20 hover:text-violet-400 border border-slate-600 hover:border-violet-500/40'
                : 'opacity-0 group-hover:opacity-30 bg-slate-700 text-gray-600 border border-slate-700 cursor-not-allowed'
          }`}>
          {isPinned ? '📌' : '+'}
        </button>
      )}

      <span className="text-3xl leading-none">{badge.icon}</span>
      <div className="text-center">
        <p className="text-xs font-semibold text-gray-200 line-clamp-2 leading-tight">{badge.label}</p>
        <p className="text-[10px] text-gray-500 mt-1 line-clamp-2 leading-tight">{badge.desc}</p>
      </div>
      {badge.earned && badge.earnedAt && (
        <p className="text-[9px] text-gray-600 mt-auto">
          {new Date(badge.earnedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' })}
        </p>
      )}
      {badge.earned && (
        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: accent }} />
      )}
    </div>
  );
}

// ─── Carte badge secret débloqué ──────────────────────────────────────────────

function SecretBadgeCard({
  badge,
  isPinned,
  canPin,
  onTogglePin,
}: {
  badge: Badge;
  isPinned: boolean;
  canPin: boolean;
  onTogglePin: (id: string) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2.5 p-4 rounded-xl border transition-all select-none relative group"
      style={{ borderColor: 'rgba(167,139,250,0.35)', background: 'rgba(167,139,250,0.07)' }}>
      {/* Pin button */}
      <button
        onClick={() => onTogglePin(badge.id)}
        disabled={!canPin && !isPinned}
        title={isPinned ? 'Désépingler' : canPin ? 'Épingler à la vitrine' : 'Vitrine pleine (max 5)'}
        className={`absolute top-2 right-2 w-6 h-6 rounded-md flex items-center justify-center text-[11px] transition-all ${
          isPinned
            ? 'bg-violet-500/25 text-violet-400 border border-violet-500/40 hover:bg-red-500/20 hover:text-red-400 hover:border-red-500/40'
            : canPin
              ? 'opacity-0 group-hover:opacity-100 border text-gray-500 hover:text-violet-400'
              : 'opacity-0 cursor-not-allowed'
        }`}
        style={{ borderColor: 'rgba(167,139,250,0.3)', background: 'rgba(167,139,250,0.06)' }}>
        {isPinned ? '📌' : '+'}
      </button>

      <span className="text-3xl leading-none" style={{ filter: 'drop-shadow(0 0 8px rgba(167,139,250,0.65))' }}>
        {badge.icon}
      </span>
      <div className="text-center">
        <p className="text-xs font-semibold line-clamp-2 leading-tight" style={{ color: '#c4b5fd' }}>
          {badge.label}
        </p>
        {badge.earnedAt && (
          <p className="text-[9px] text-purple-400/50 mt-1">
            {new Date(badge.earnedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: '2-digit' })}
          </p>
        )}
      </div>
      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: '#a78bfa' }} />
    </div>
  );
}

// ─── Carte mystère (secret non débloqué) ─────────────────────────────────────

function MysteryCard() {
  return (
    <div className="flex flex-col items-center gap-2.5 p-4 rounded-xl border border-slate-700/30 bg-slate-800/20 select-none"
      style={{ filter: 'blur(0px)' }}>
      <div className="w-9 h-9 rounded-full bg-slate-700/40 flex items-center justify-center text-xl text-slate-600">
        ?
      </div>
      <div className="text-center">
        <p className="text-xs font-semibold text-slate-700">???</p>
        <p className="text-[10px] text-slate-800 mt-1">Secret</p>
      </div>
      <span className="w-1.5 h-1.5 rounded-full bg-slate-700/50" />
    </div>
  );
}
