'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usersApi, getUser, formatMinutes, STATUS_LABELS, STATUS_COLORS } from '@/lib/api';
import { useCountUp } from '@/hooks/useCountUp';
import { useStaggerReveal } from '@/hooks/useStaggerReveal';

// ── Chargement sans SSR pour éviter le crash Recharts (needs DOM dimensions) ─
const ActivityChart = dynamic(() => import('./charts/ActivityChart'), {
  ssr: false,
  loading: () => <div className="h-[220px] animate-pulse bg-slate-700/40 rounded-lg" />,
});
const PlatformChart = dynamic(() => import('./charts/PlatformChart'), {
  ssr: false,
  loading: () => <div className="h-[220px] animate-pulse bg-slate-700/40 rounded-lg" />,
});

// ─────────────────────────────────────────────────────────────────────────────

interface PinnedGame {
  id: number;
  title: string;
  coverUrl: string | null;
  platform: string | null;
}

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

interface XPInfo {
  xp: number;
  level: number;
  xpInCurrentLevel: number;
  xpToNextLevel: number;
  xpPerLevel: number;
}

interface ProfileData {
  id: string;
  username: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string | null;
  accentColor: string | null;
  location: string | null;
  birthYear: number | null;
  isPublic: boolean;
  pinnedGames: PinnedGame[];
  pinnedBadges: PinnedBadge[];
  badges: Badge[];
  xpInfo: XPInfo;
  createdAt: string;
  stats: {
    totalGames: number;
    totalPlayTime: number;
    completedCount: number;
    averageRating: number | null;
    byStatus: Record<string, number>;
    topGenres: { genre: string; count: number }[];
    activityByMonth: { month: string; added: number; completed: number }[];
    byPlatform: { platform: string; count: number }[];
    ratingDistribution: { rating: number; count: number }[];
    completionRate: number | null;
    startedCount: number;
  };
}

const DEFAULT_ACCENT = '#7c3aed'; // violet

/** Carte stat animée — démarre le compteur dès que la carte entre dans le viewport. */
function StatCard({
  label, rawValue, color, icon, formatFn,
}: {
  label:     string;
  rawValue:  number;
  color:     string;
  icon:      string;
  /** Formatteur affiché pendant ET après l'animation (ex: formatMinutes). */
  formatFn?: (n: number) => string;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setInView(true); io.disconnect(); } },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const display = useCountUp(rawValue, {
    duration: 1500,
    delay:    200,
    enabled:  inView,
    format:   formatFn,
  });

  return (
    <div ref={cardRef} className="bg-slate-800 border border-slate-700 rounded-xl p-4 text-center">
      <p className="text-2xl mb-1">{icon}</p>
      <p className={`text-2xl font-bold ${color} tabular-nums`}>{display}</p>
      <p className="text-xs text-gray-500 mt-1">{label}</p>
    </div>
  );
}

/** Barre XP animée — s'étend de 0 → pct% au montage. */
function XPBar({ pct, accent }: { pct: number; accent: string }) {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    import('animejs').then(({ animate }) => {
      animate(el, {
        width  : [`0%`, `${pct}%`],
        opacity: [0.4, 1],
        duration: 1100,
        ease   : 'outExpo',
        delay  : 200,
      });
    });
  }, [pct]); // eslint-disable-line

  return (
    <div className="h-3 bg-slate-700 rounded-full overflow-hidden">
      <div
        ref={barRef}
        style={{
          height    : '100%',
          width     : '0%',
          borderRadius: '9999px',
          background: `linear-gradient(90deg, ${accent}, ${accent}cc)`,
          boxShadow : `0 0 12px ${accent}88`,
        }}
      />
    </div>
  );
}

/** Helper : renvoie la version affichable d'une coverUrl (gère les // IGDB). */
function coverSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  const fixed = url.startsWith('//') ? 'https:' + url : url;
  return fixed.replace('t_thumb', 't_cover_big');
}

const STATUS_ORDER = ['PLAYING', 'COMPLETED', 'FULL_COMPLETED', 'BACKLOG', 'WISHLIST', 'DROPPED'];
const PLATFORM_COLORS = ['#3b82f6','#8b5cf6','#10b981','#f59e0b','#ef4444','#06b6d4','#ec4899','#84cc16'];
const RATING_COLOR = (r: number) => r >= 8 ? '#22c55e' : r >= 5 ? '#eab308' : '#ef4444';

export default function ProfilePage() {
  const router = useRouter();
  const currentUser = getUser();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser) { router.push('/login'); return; }
    usersApi.getProfile()
      .then((data: ProfileData) => { setProfile(data); })
      .catch(() => router.push('/login'))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line

  if (loading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <p className="text-5xl animate-pulse">👤</p>
    </div>
  );
  if (!profile) return null;

  const { stats } = profile;
  const totalGamesForBar = Math.max(stats.totalGames, 1);
  const maxGenreCount = Math.max(...stats.topGenres.map((g) => g.count), 1);
  const maxRatingCount = Math.max(...stats.ratingDistribution.map((r) => r.count), 1);
  const memberSince = new Date(profile.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const accent = profile.accentColor || DEFAULT_ACCENT;
  const displayName = profile.displayName || profile.username;
  const hasPlatformData = stats.byPlatform.some((p) => p.platform !== 'Non renseigné');
  const hasActivity = stats.activityByMonth.some((m) => m.added > 0 || m.completed > 0);
  const hasRatings = stats.ratingDistribution.some((r) => r.count > 0);

  return (
    <div className="min-h-screen bg-slate-900 text-white">

      {/* ── Header avec banner ──────────────────────────────────────────────── */}
      <div className="relative">
        {/* Bannière (image custom OU dégradé basé sur accent) */}
        <div className="h-44 sm:h-56 w-full relative overflow-hidden border-b border-slate-700"
          style={profile.bannerUrl
            ? { backgroundImage: `url(${profile.bannerUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
            : { background: `linear-gradient(135deg, ${accent}99 0%, #0f172a 70%)` }}>
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent" />
        </div>

        <div className="max-w-7xl mx-auto px-6 -mt-16 relative">
          <div className="flex items-end gap-5 flex-wrap sm:flex-nowrap">
            {/* Avatar — image OU initiale en cercle accent-colored */}
            {profile.avatarUrl ? (
              <img src={profile.avatarUrl} alt={displayName}
                className="w-28 h-28 rounded-full object-cover ring-4 ring-slate-900 shadow-xl flex-shrink-0"
                style={{ boxShadow: `0 0 0 2px ${accent}` }} />
            ) : (
              <div className="w-28 h-28 rounded-full ring-4 ring-slate-900 flex items-center justify-center text-4xl font-bold flex-shrink-0 shadow-xl"
                style={{ background: `linear-gradient(135deg, ${accent}, #1e293b)` }}>
                {displayName[0].toUpperCase()}
              </div>
            )}

            <div className="flex-1 min-w-0 pb-2">
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-bold">{displayName}</h1>
                {profile.displayName && (
                  <span className="text-sm text-gray-400">@{profile.username}</span>
                )}
                {!profile.isPublic && (
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 rounded-full">
                    🔒 Privé
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-400 mt-1 max-w-2xl">
                {profile.bio || <span className="text-gray-600 italic">Aucune bio — clique sur "Personnaliser" pour en ajouter une</span>}
              </p>
              <div className="flex items-center gap-3 mt-2 text-xs text-gray-500 flex-wrap">
                <span>📅 Membre depuis {memberSince}</span>
                {profile.location && <span>📍 {profile.location}</span>}
                {profile.birthYear && <span>🎂 {new Date().getFullYear() - profile.birthYear} ans</span>}
              </div>
            </div>

            <Link href="/profile/edit"
              className="text-white font-bold px-4 py-2 rounded-xl text-sm transition-all hover:brightness-110 flex-shrink-0"
              style={{ background: accent, boxShadow: `0 0 16px ${accent}66` }}>
              ⚙️ Personnaliser
            </Link>
          </div>

          {/* Top 10 personnel — visible seulement si l'utilisateur en a classé */}
          {profile.pinnedGames.length > 0 && (
            <div className="mt-6 mb-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3 flex items-center gap-2">
                <span style={{ color: accent }}>🏅</span> Mon Top {profile.pinnedGames.length}
                <span className="text-gray-600 font-normal normal-case tracking-normal">— par ordre de préférence</span>
              </h2>
              <div className="flex gap-3 overflow-x-auto pb-2 pt-3 pl-2" style={{ scrollbarWidth: 'none' }}>
                {profile.pinnedGames.map((g, idx) => (
                  <Link key={g.id} href={`/games/${g.id}`}
                    className="flex-shrink-0 w-28 group relative">
                    <div className="aspect-[3/4] rounded-lg overflow-hidden bg-slate-800 border border-slate-700 group-hover:border-violet-400 transition-all shadow-lg group-hover:-translate-y-0.5"
                      style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                      {coverSrc(g.coverUrl)
                        ? <img src={coverSrc(g.coverUrl)!} alt={g.title} className="w-full h-full object-cover" />
                        : <div className="w-full h-full flex items-center justify-center text-2xl text-gray-600">👾</div>}
                    </div>
                    {/* Badge rang #N en haut à gauche, accentué */}
                    <div className="absolute -top-2 -left-2 w-9 h-9 rounded-full flex items-center justify-center text-sm font-extrabold text-white shadow-lg ring-2 ring-slate-900"
                      style={{ background: accent, boxShadow: `0 0 14px ${accent}66` }}>
                      #{idx + 1}
                    </div>
                    <p className="text-[11px] text-gray-300 mt-1.5 line-clamp-2 group-hover:text-white transition-colors">{g.title}</p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8 space-y-6">

        {/* ── 5 stat cards animées ──────────────────────────────────────────── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatCard label="Jeux"       rawValue={stats.totalGames}     color="text-blue-400"    icon="🎮" />
          <StatCard label="Temps joué" rawValue={stats.totalPlayTime}  color="text-green-400"   icon="⏱️"
            formatFn={(n) => formatMinutes(Math.round(n))} />
          <StatCard label="Terminés"   rawValue={stats.completedCount} color="text-yellow-400"  icon="🏆" />
          <StatCard label="Note moy."  rawValue={stats.averageRating ?? 0} color="text-purple-400" icon="⭐"
            formatFn={(n) => n < 0.05 ? '—' : `${n.toFixed(1)}/10`} />
          <StatCard label="Complétion" rawValue={stats.completionRate ?? 0} color="text-emerald-400" icon="📈"
            formatFn={(n) => n < 0.5 ? '—' : `${Math.round(n)}%`} />
        </div>

        {/* ── XP & Niveau ───────────────────────────────────────────────────── */}
        {profile.xpInfo && (
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                {/* Cercle niveau */}
                <div className="w-14 h-14 rounded-full flex items-center justify-center text-lg font-extrabold text-white shadow-lg flex-shrink-0"
                  style={{ background: `linear-gradient(135deg, ${accent}, ${accent}88)`, boxShadow: `0 0 20px ${accent}55` }}>
                  {profile.xpInfo.level}
                </div>
                <div>
                  <p className="font-bold text-white text-base">Niveau {profile.xpInfo.level}</p>
                  <p className="text-xs text-gray-400">{profile.xpInfo.xp.toLocaleString('fr-FR')} XP total</p>
                </div>
              </div>
              <div className="text-right text-xs text-gray-500">
                <p>{profile.xpInfo.xpInCurrentLevel} / {profile.xpInfo.xpPerLevel} XP</p>
                <p className="text-gray-600">Prochain niveau dans {profile.xpInfo.xpToNextLevel} XP</p>
              </div>
            </div>
            {/* Barre de progression XP — animée au montage */}
            <XPBar
              pct={Math.round((profile.xpInfo.xpInCurrentLevel / profile.xpInfo.xpPerLevel) * 100)}
              accent={accent}
            />
          </div>
        )}

        {/* ── Vitrine badges épinglés ───────────────────────────────────────── */}
        {profile.pinnedBadges && profile.pinnedBadges.length > 0 && (
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold flex items-center gap-2">
                <span>📌</span> Vitrine
                <span className="text-xs font-normal text-gray-400 ml-1">badges mis en avant</span>
              </h2>
              <Link href="/trophies" className="text-xs text-gray-500 hover:text-violet-400 transition-colors">
                Gérer →
              </Link>
            </div>
            <div className="flex gap-4 flex-wrap">
              {profile.pinnedBadges.map((badge) => (
                <div key={badge.id}
                  title={`${badge.label}${badge.earnedAt ? '\nObtenu le ' + new Date(badge.earnedAt).toLocaleDateString('fr-FR') : ''}`}
                  className="flex flex-col items-center gap-2 cursor-default select-none group">
                  <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl shadow-lg transition-transform group-hover:scale-105"
                    style={badge.isSecret
                      ? { background: 'rgba(167,139,250,0.12)', border: '1px solid rgba(167,139,250,0.35)', boxShadow: '0 0 20px rgba(167,139,250,0.15)' }
                      : { background: 'rgba(255,255,255,0.06)', border: `1px solid ${accent}44`, boxShadow: `0 0 16px ${accent}22` }}>
                    <span style={badge.isSecret ? { filter: 'drop-shadow(0 0 8px rgba(167,139,250,0.7))' } : undefined}>
                      {badge.icon}
                    </span>
                  </div>
                  <span className="text-[11px] font-medium text-center max-w-[64px] leading-tight"
                    style={{ color: badge.isSecret ? '#c4b5fd' : '#d1d5db' }}>
                    {badge.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Badges ────────────────────────────────────────────────────────── */}
        {profile.badges && (() => {
          const earnedRegular = profile.badges.filter((b) => !b.isSecret && b.earned);
          const earnedSecret  = profile.badges.filter((b) => b.isSecret  && b.earned);
          const totalRegular  = profile.badges.filter((b) => !b.isSecret).length;
          if (earnedRegular.length === 0 && earnedSecret.length === 0) return null;
          return (
            <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <h2 className="font-bold flex items-center gap-2 flex-wrap">
                  <span>🏆</span> Trophées
                  <span className="text-xs font-normal text-gray-400 ml-1">
                    {earnedRegular.length} / {totalRegular} débloqués
                  </span>
                  {earnedSecret.length > 0 && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                      style={{ color: '#a78bfa', borderColor: 'rgba(167,139,250,0.3)', background: 'rgba(167,139,250,0.08)' }}>
                      ✦ {earnedSecret.length} secret{earnedSecret.length > 1 ? 's' : ''}
                    </span>
                  )}
                </h2>
                <Link href="/trophies"
                  className="text-xs px-3 py-1.5 rounded-lg border border-slate-600 text-gray-400 hover:text-white hover:border-violet-500 transition-all">
                  Voir tous les trophées →
                </Link>
              </div>

              {/* Badges normaux gagnés */}
              {earnedRegular.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
                  {earnedRegular.map((badge) => (
                    <div key={badge.id}
                      title={`${badge.label} — ${badge.desc}${badge.earnedAt ? '\nObtenu le ' + new Date(badge.earnedAt).toLocaleDateString('fr-FR') : ''}`}
                      className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl border border-slate-600 bg-slate-700/60 cursor-default select-none transition-all hover:border-slate-500">
                      <span className="text-2xl leading-none">{badge.icon}</span>
                      <span className="text-[10px] text-center leading-tight text-gray-300 font-medium line-clamp-2">
                        {badge.label}
                      </span>
                      <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: accent }} />
                    </div>
                  ))}
                </div>
              )}

              {/* Secrets gagnés */}
              {earnedSecret.length > 0 && (
                <div className={earnedRegular.length > 0 ? 'mt-4 pt-4 border-t border-slate-700/60' : ''}>
                  {earnedRegular.length > 0 && (
                    <p className="text-[10px] font-bold uppercase tracking-widest mb-3" style={{ color: '#a78bfa' }}>
                      ✦ Succès secrets
                    </p>
                  )}
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
                    {earnedSecret.map((badge) => (
                      <div key={badge.id}
                        title={`${badge.label}${badge.earnedAt ? '\nObtenu le ' + new Date(badge.earnedAt).toLocaleDateString('fr-FR') : ''}`}
                        className="flex flex-col items-center gap-1.5 p-2.5 rounded-xl border cursor-default select-none"
                        style={{ borderColor: 'rgba(167,139,250,0.35)', background: 'rgba(167,139,250,0.07)' }}>
                        <span className="text-2xl leading-none" style={{ filter: 'drop-shadow(0 0 6px rgba(167,139,250,0.6))' }}>
                          {badge.icon}
                        </span>
                        <span className="text-[10px] text-center leading-tight font-medium line-clamp-2" style={{ color: '#c4b5fd' }}>
                          {badge.label}
                        </span>
                        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: '#a78bfa' }} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* ── Activité mensuelle (pleine largeur) ───────────────────────────── */}
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
          <h2 className="font-bold mb-5 flex items-center gap-2">
            <span>📅</span> Activité — 12 derniers mois
          </h2>
          {!hasActivity ? (
            <p className="text-gray-500 text-sm text-center py-8">
              Pas encore d'activité enregistrée sur cette période.
            </p>
          ) : (
            <ActivityChart data={stats.activityByMonth} />
          )}
          <div className="flex gap-5 mt-3 justify-center">
            <span className="flex items-center gap-1.5 text-xs text-gray-400">
              <span className="w-3 h-3 rounded-sm bg-blue-500 inline-block" /> Ajoutés
            </span>
            <span className="flex items-center gap-1.5 text-xs text-gray-400">
              <span className="w-3 h-3 rounded-sm bg-green-500 inline-block" /> Terminés
            </span>
          </div>
        </div>

        {/* ── Bibliothèque + Genres (2 col) ─────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2"><span>📊</span> Bibliothèque</h2>
            {stats.totalGames === 0 ? (
              <p className="text-gray-500 text-sm text-center py-4">Aucun jeu ajouté.</p>
            ) : (
              <div className="space-y-3">
                {STATUS_ORDER.map((status) => {
                  const count = stats.byStatus[status] || 0;
                  if (!count) return null;
                  const pct = Math.round((count / totalGamesForBar) * 100);
                  return (
                    <div key={status}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-gray-300">{STATUS_LABELS[status]}</span>
                        <span className="text-gray-500">{count} ({pct}%)</span>
                      </div>
                      <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full transition-all duration-500 ${STATUS_COLORS[status]}`}
                          style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2"><span>🎯</span> Genres favoris</h2>
            {stats.topGenres.length === 0 ? (
              <p className="text-gray-500 text-sm text-center py-4">
                Ajoute des jeux pour voir tes genres favoris.
              </p>
            ) : (
              <div className="space-y-3">
                {stats.topGenres.map(({ genre, count }) => {
                  const pct = Math.round((count / maxGenreCount) * 100);
                  return (
                    <div key={genre}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-gray-300">{genre}</span>
                        <span className="text-gray-500">{count} jeu{count > 1 ? 'x' : ''}</span>
                      </div>
                      <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
                        <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-500"
                          style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Notes + Plateformes (2 col) ───────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2"><span>⭐</span> Distribution des notes</h2>
            {!hasRatings ? (
              <p className="text-gray-500 text-sm text-center py-4">Pas encore de notes données.</p>
            ) : (
              <div className="space-y-2 mt-2">
                {stats.ratingDistribution.map(({ rating, count }) => {
                  const pct = Math.round((count / maxRatingCount) * 100);
                  const displayWidth = count > 0 ? Math.max(pct, 5) : 0;
                  return (
                    <div key={rating} className="flex items-center gap-3">
                      <span className="text-xs text-gray-400 w-4 text-right flex-shrink-0 font-medium">{rating}</span>
                      <div className="flex-1 h-6 bg-slate-700 rounded overflow-hidden">
                        <div className="h-full rounded flex items-center justify-end pr-2 transition-all duration-500"
                          style={{ width: `${displayWidth}%`, backgroundColor: RATING_COLOR(rating) }}>
                          {count > 0 && (
                            <span className="text-[10px] font-bold text-white leading-none">{count}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2"><span>🕹️</span> Plateformes</h2>
            {!hasPlatformData ? (
              <p className="text-gray-500 text-sm text-center py-4">
                Renseigne ta plateforme dans la bibliothèque pour voir ce graphique.
              </p>
            ) : (
              <PlatformChart
                data={stats.byPlatform.filter((p) => p.platform !== 'Non renseigné')}
                colors={PLATFORM_COLORS}
              />
            )}
          </div>
        </div>

        {/* ── CTA ───────────────────────────────────────────────────────────── */}
        <div className="flex gap-3 flex-wrap pb-4">
          <Link href="/library"
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-colors">
            📚 Ma bibliothèque
          </Link>
          <Link href="/feed"
            className="text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-all hover:brightness-110"
            style={{ background: accent, boxShadow: `0 0 14px ${accent}44` }}>
            📡 Fil d'activité
          </Link>
          <Link href={`/u/${profile.username}`}
            className="bg-slate-700 hover:bg-slate-600 text-gray-300 font-medium px-5 py-2.5 rounded-xl text-sm transition-colors">
            🌐 Mon profil public
          </Link>
          <Link href="/"
            className="bg-slate-700 hover:bg-slate-600 text-gray-300 font-medium px-5 py-2.5 rounded-xl text-sm transition-colors">
            🔍 Rechercher des jeux
          </Link>
        </div>
      </div>
    </div>
  );
}
