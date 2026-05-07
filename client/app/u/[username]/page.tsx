'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { libraryApi, socialApi, getUser, formatMinutes, STATUS_LABELS, STATUS_COLORS, shortPlatforms } from '@/lib/api';

interface GameEntry {
  id: string;
  status: string;
  playTime: number;
  rating: number | null;
  isFavorite: boolean;
  ownedPlatform: string | null;
  addedAt: string;
  game: {
    id: number;
    title: string;
    coverUrl: string | null;
    genres: string | null;
    platform: string | null;
    gameModes: string | null;
  };
}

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
  earned: boolean;
  earnedAt: string | null;
}

interface XPInfo {
  xp: number;
  level: number;
  xpInCurrentLevel: number;
  xpToNextLevel: number;
  xpPerLevel: number;
}

interface PublicProfile {
  user: {
    id: string;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
    bannerUrl: string | null;
    bio: string | null;
    accentColor: string | null;
    location: string | null;
    birthYear: number | null;
    isPublic: boolean;
    createdAt: string;
    // Contacts sociaux
    discordTag:   string | null;
    twitterUrl:   string | null;
    twitchUrl:    string | null;
    steamUrl:     string | null;
    psnId:        string | null;
    xboxGamertag: string | null;
  };
  pinnedGames: PinnedGame[];
  badges: Badge[];
  xpInfo: XPInfo;
  entries: GameEntry[];
  stats: {
    totalPlayTime: number;
    byStatus: Record<string, number>;
    total: number;
    completedCount: number;
  };
}

const DEFAULT_ACCENT = '#7c3aed';

const STATUS_ORDER = ['PLAYING', 'COMPLETED', 'FULL_COMPLETED', 'BACKLOG', 'WISHLIST', 'DROPPED'];

function coverSrc(url: string | null | undefined): string {
  if (!url) return '/placeholder-cover.jpg';
  const fixed = url.startsWith('//') ? 'https:' + url : url;
  return fixed.replace('t_thumb', 't_cover_big');
}

interface CompatibilityData {
  score: number;
  details: { gameOverlap: number; genreMatch: number; ratingAffinity: number };
  sharedGames: { id: number; title: string; coverUrl: string | null }[];
  sharedCount: number;
}

export default function PublicProfilePage() {
  const { username } = useParams<{ username: string }>();
  const currentUser = getUser();
  const [data, setData] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [activeStatus, setActiveStatus] = useState<string | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [socialStats, setSocialStats] = useState<{ followersCount: number; followingCount: number } | null>(null);
  const [compatibility, setCompatibility] = useState<CompatibilityData | null>(null);
  const [blockStatus, setBlockStatus] = useState<{ blockedByMe: boolean; blockedByThem: boolean }>({ blockedByMe: false, blockedByThem: false });
  const [blockLoading, setBlockLoading] = useState(false);

  useEffect(() => {
    if (!username) return;
    const uname = username as string;
    Promise.all([
      libraryApi.getPublicLibrary(uname),
      socialApi.getStats(uname),
      ...(currentUser ? [socialApi.isFollowing(uname)] : []),
    ])
      .then(([lib, stats, followRes]: any[]) => {
        setData(lib);
        setSocialStats(stats);
        if (followRes) setIsFollowing(followRes.following);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));

    // Compatibilité + statut de blocage — seulement si connecté et pas son propre profil
    if (currentUser && currentUser.username !== uname) {
      socialApi.getCompatibility(uname).then((c: any) => setCompatibility(c)).catch(() => {});
      socialApi.blockStatus(uname).then(setBlockStatus).catch(() => {});
    }
  }, [username]); // eslint-disable-line

  const handleFollow = async () => {
    if (!currentUser || followLoading) return;
    setFollowLoading(true);
    try {
      const uname = username as string;
      if (isFollowing) {
        await socialApi.unfollow(uname);
        setIsFollowing(false);
        setSocialStats((s) => s ? { ...s, followersCount: s.followersCount - 1 } : s);
      } else {
        await socialApi.follow(uname);
        setIsFollowing(true);
        setSocialStats((s) => s ? { ...s, followersCount: s.followersCount + 1 } : s);
      }
    } catch {}
    finally { setFollowLoading(false); }
  };

  const handleBlock = async () => {
    if (!currentUser || blockLoading) return;
    const uname = username as string;
    if (!blockStatus.blockedByMe && !confirm(`Bloquer @${uname} ? Il ne pourra plus voir ton profil ni interagir avec toi.`)) return;
    setBlockLoading(true);
    try {
      if (blockStatus.blockedByMe) {
        await socialApi.unblock(uname);
        setBlockStatus((s) => ({ ...s, blockedByMe: false }));
      } else {
        await socialApi.block(uname);
        setBlockStatus((s) => ({ ...s, blockedByMe: true }));
        setIsFollowing(false);
      }
    } catch {}
    finally { setBlockLoading(false); }
  };

  // ── Tous les hooks AVANT les early returns (Rules of Hooks) ───────────────
  const entries = data?.entries ?? [];

  const { topGenres, maxGenreCount } = useMemo(() => {
    const genreCounts: Record<string, number> = {};
    entries.forEach((e) => {
      if (e.game.genres) {
        try {
          const genres: string[] = JSON.parse(e.game.genres);
          genres.forEach((g) => { genreCounts[g] = (genreCounts[g] || 0) + 1; });
        } catch {}
      }
    });
    const top = Object.entries(genreCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 6)
      .map(([genre, count]) => ({ genre, count }));
    return { topGenres: top, maxGenreCount: Math.max(...top.map((g) => g.count), 1) };
  }, [entries]);

  const averageRating = useMemo(() => {
    const rated = entries.filter((e) => e.rating != null);
    return rated.length > 0
      ? Math.round(rated.reduce((acc, e) => acc + (e.rating ?? 0), 0) / rated.length * 10) / 10
      : null;
  }, [entries]);

  const filteredEntries = useMemo(
    () => activeStatus ? entries.filter((e) => e.status === activeStatus) : entries,
    [entries, activeStatus],
  );

  // ── Early returns après tous les hooks ───────────────────────────────────
  if (loading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="text-center">
        <p className="text-5xl mb-4 animate-pulse">👤</p>
        <p className="text-gray-400">Chargement du profil…</p>
      </div>
    </div>
  );

  if (notFound || !data) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="text-center space-y-4">
        <p className="text-5xl">🕵️</p>
        <p className="text-xl font-bold text-white">Profil introuvable</p>
        <p className="text-gray-400">L'utilisateur <strong>@{username}</strong> n'existe pas.</p>
        <Link href="/" className="inline-block mt-4 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-xl text-sm font-medium transition-colors">
          Retour à l'accueil
        </Link>
      </div>
    </div>
  );

  const { user, stats, pinnedGames, badges, xpInfo } = data;
  const memberSince = new Date(user.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const totalGamesForBar = Math.max(stats.total, 1);
  const accent = user.accentColor || DEFAULT_ACCENT;
  const displayName = user.displayName || user.username;

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      {/* Header avec banner + accent + pinned */}
      <div className="relative">
        <div className="h-44 sm:h-56 w-full relative overflow-hidden border-b border-slate-700"
          style={user.bannerUrl
            ? { backgroundImage: `url(${user.bannerUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
            : { background: `linear-gradient(135deg, ${accent}99 0%, #0f172a 70%)` }}>
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent" />
        </div>

        <div className="max-w-5xl mx-auto px-6 -mt-16 relative">
          <div className="flex items-end gap-5 flex-wrap sm:flex-nowrap">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt={displayName}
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
                {user.displayName && (
                  <span className="text-sm text-gray-400">@{user.username}</span>
                )}
                {/* Niveau */}
                {xpInfo && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full text-white"
                    style={{ background: accent }}>
                    Niv. {xpInfo.level}
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-400 mt-1 max-w-2xl">
                {user.bio || <span className="text-gray-600 italic">Aucune bio</span>}
              </p>
              <div className="flex items-center gap-3 mt-2 text-xs text-gray-500 flex-wrap">
                <span>📅 Membre depuis {memberSince}</span>
                {user.location && <span>📍 {user.location}</span>}
                {user.birthYear && <span>🎂 {new Date().getFullYear() - user.birthYear} ans</span>}
                {socialStats && (
                  <>
                    <span className="text-gray-600">·</span>
                    <span><strong className="text-gray-300">{socialStats.followersCount}</strong> followers</span>
                    <span><strong className="text-gray-300">{socialStats.followingCount}</strong> abonnements</span>
                  </>
                )}
              </div>

              {/* Contacts sociaux */}
              {(user.discordTag || user.twitterUrl || user.twitchUrl || user.steamUrl || user.psnId || user.xboxGamertag) && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {user.discordTag && (
                    <span className="flex items-center gap-1.5 text-xs bg-indigo-900/40 border border-indigo-700/40 text-indigo-300 px-2.5 py-1 rounded-full">
                      <span>💬</span> {user.discordTag}
                    </span>
                  )}
                  {user.twitterUrl && (
                    <a href={`https://x.com/${user.twitterUrl}`} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs bg-sky-900/40 border border-sky-700/40 text-sky-300 px-2.5 py-1 rounded-full hover:bg-sky-900/60 transition-colors">
                      𝕏 @{user.twitterUrl}
                    </a>
                  )}
                  {user.twitchUrl && (
                    <a href={`https://twitch.tv/${user.twitchUrl}`} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs bg-purple-900/40 border border-purple-700/40 text-purple-300 px-2.5 py-1 rounded-full hover:bg-purple-900/60 transition-colors">
                      🎮 {user.twitchUrl}
                    </a>
                  )}
                  {user.steamUrl && (
                    <a href={user.steamUrl.startsWith('http') ? user.steamUrl : `https://steamcommunity.com/id/${user.steamUrl}`}
                      target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs bg-blue-900/40 border border-blue-700/40 text-blue-300 px-2.5 py-1 rounded-full hover:bg-blue-900/60 transition-colors">
                      🖥️ Steam
                    </a>
                  )}
                  {user.psnId && (
                    <span className="flex items-center gap-1.5 text-xs bg-blue-900/40 border border-blue-600/40 text-blue-200 px-2.5 py-1 rounded-full">
                      🎮 PSN: {user.psnId}
                    </span>
                  )}
                  {user.xboxGamertag && (
                    <span className="flex items-center gap-1.5 text-xs bg-green-900/40 border border-green-700/40 text-green-300 px-2.5 py-1 rounded-full">
                      🟢 Xbox: {user.xboxGamertag}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Actions — visible seulement si connecté et pas son propre profil */}
            {currentUser && currentUser.username !== user.username && (
              <div className="flex flex-col gap-2 flex-shrink-0">
                {/* Bannière "bloqué par cet utilisateur" */}
                {blockStatus.blockedByThem && (
                  <p className="text-xs text-orange-400 bg-orange-900/20 border border-orange-700/30 rounded-lg px-3 py-1.5 text-center">
                    ⚠️ Cet utilisateur t&apos;a bloqué
                  </p>
                )}
                {/* Follow */}
                {!blockStatus.blockedByMe && !blockStatus.blockedByThem && (
                  <button
                    onClick={handleFollow}
                    disabled={followLoading}
                    className="font-bold px-5 py-2.5 rounded-xl text-sm transition-all disabled:opacity-60"
                    style={isFollowing
                      ? { background: 'transparent', border: `2px solid ${accent}`, color: accent }
                      : { background: accent, color: 'white', boxShadow: `0 0 16px ${accent}55` }}>
                    {followLoading ? '…' : isFollowing ? '✓ Suivi' : '+ Suivre'}
                  </button>
                )}
                {/* Bloquer / Débloquer */}
                <button
                  onClick={handleBlock}
                  disabled={blockLoading}
                  className={`text-xs px-4 py-2 rounded-xl transition-colors disabled:opacity-50 border ${
                    blockStatus.blockedByMe
                      ? 'border-orange-600/40 text-orange-400 hover:bg-orange-900/20'
                      : 'border-slate-600 text-gray-500 hover:border-red-600/40 hover:text-red-400'
                  }`}>
                  {blockLoading ? '…' : blockStatus.blockedByMe ? '🚫 Bloqué · Débloquer' : '🚫 Bloquer'}
                </button>
              </div>
            )}
          </div>

          {pinnedGames.length > 0 && (
            <div className="mt-6 mb-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3 flex items-center gap-2">
                <span style={{ color: accent }}>🏅</span> Top {pinnedGames.length} de {displayName}
                <span className="text-gray-600 font-normal normal-case tracking-normal">— par ordre de préférence</span>
              </h2>
              <div className="flex gap-3 overflow-x-auto pb-2" style={{ scrollbarWidth: 'none' }}>
                {pinnedGames.map((g, idx) => (
                  <Link key={g.id} href={`/games/${g.id}`} className="flex-shrink-0 w-28 group relative">
                    <div className="aspect-[3/4] rounded-lg overflow-hidden bg-slate-800 border border-slate-700 group-hover:border-violet-400 transition-all shadow-lg group-hover:-translate-y-0.5">
                      {g.coverUrl
                        ? <img src={coverSrc(g.coverUrl)} alt={g.title} className="w-full h-full object-cover" />
                        : <div className="w-full h-full flex items-center justify-center text-2xl text-gray-600">👾</div>}
                    </div>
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

      <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">
        {/* Stats cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Jeux', value: stats.total, color: 'text-blue-400', icon: '🎮' },
            { label: 'Temps joué', value: formatMinutes(stats.totalPlayTime), color: 'text-green-400', icon: '⏱️' },
            { label: 'Terminés', value: stats.completedCount, color: 'text-yellow-400', icon: '🏆' },
            { label: 'Note moy.', value: averageRating ? `${averageRating}/10` : '—', color: 'text-purple-400', icon: '⭐' },
          ].map((s) => (
            <div key={s.label} className="bg-slate-800 border border-slate-700 rounded-xl p-4 text-center">
              <p className="text-2xl mb-1">{s.icon}</p>
              <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
              <p className="text-xs text-gray-500 mt-1">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Liens bibliothèque + stats — visibles uniquement si c'est son propre profil */}
        {currentUser?.username === user.username && (
          <div className="flex gap-3">
            <Link href="/library"
              className="flex-1 flex items-center justify-center gap-2 bg-slate-800/60 border border-slate-700/60 hover:border-violet-500/50 hover:bg-slate-800 rounded-xl py-2.5 text-sm font-semibold text-gray-300 hover:text-white transition-all">
              📚 Ma bibliothèque
            </Link>
            <Link href="/library/stats"
              className="flex-1 flex items-center justify-center gap-2 bg-slate-800/60 border border-slate-700/60 hover:border-violet-500/50 hover:bg-slate-800 rounded-xl py-2.5 text-sm font-semibold text-gray-300 hover:text-white transition-all">
              📊 Mes statistiques
            </Link>
          </div>
        )}

        {/* ── XP & Niveau ───────────────────────────────────────────────────── */}
        {xpInfo && (
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full flex items-center justify-center text-lg font-extrabold text-white shadow-lg flex-shrink-0"
                  style={{ background: `linear-gradient(135deg, ${accent}, ${accent}88)`, boxShadow: `0 0 20px ${accent}55` }}>
                  {xpInfo.level}
                </div>
                <div>
                  <p className="font-bold text-white text-base">Niveau {xpInfo.level}</p>
                  <p className="text-xs text-gray-400">{xpInfo.xp.toLocaleString('fr-FR')} XP total</p>
                </div>
              </div>
              <div className="text-right text-xs text-gray-500">
                <p>{xpInfo.xpInCurrentLevel} / {xpInfo.xpPerLevel} XP</p>
              </div>
            </div>
            <div className="h-3 bg-slate-700 rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${Math.round((xpInfo.xpInCurrentLevel / xpInfo.xpPerLevel) * 100)}%`,
                  background: `linear-gradient(90deg, ${accent}, ${accent}cc)`,
                  boxShadow: `0 0 12px ${accent}88`,
                }} />
            </div>
          </div>
        )}

        {/* ── Badges ────────────────────────────────────────────────────────── */}
        {badges && badges.length > 0 && (
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2">
              <span>🏆</span> Badges
              <span className="text-xs font-normal text-gray-400 ml-1">
                {badges.filter((b) => b.earned).length} / {badges.length} débloqués
              </span>
            </h2>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
              {badges.map((badge) => (
                <div key={badge.id}
                  title={badge.earned ? `${badge.label} — ${badge.desc}${badge.earnedAt ? '\nObtenu le ' + new Date(badge.earnedAt).toLocaleDateString('fr-FR') : ''}` : `🔒 ${badge.desc}`}
                  className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border transition-all cursor-default select-none ${
                    badge.earned
                      ? 'border-slate-600 bg-slate-700/60'
                      : 'border-slate-700/50 bg-slate-800/40 opacity-40 grayscale'
                  }`}>
                  <span className="text-2xl leading-none">{badge.icon}</span>
                  <span className="text-[10px] text-center leading-tight text-gray-300 font-medium line-clamp-2">
                    {badge.label}
                  </span>
                  {badge.earned && (
                    <span className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: accent }} />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Compatibilité ─────────────────────────────────────────────────── */}
        {compatibility && currentUser && currentUser.username !== user.username && (
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2">
              <span>🎯</span> Compatibilité gaming
              <span className="ml-auto text-3xl font-extrabold" style={{ color: accent }}>
                {compatibility.score}%
              </span>
            </h2>

            {/* Barre de score globale */}
            <div className="h-3 bg-slate-700 rounded-full overflow-hidden mb-4">
              <div className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${compatibility.score}%`,
                  background: `linear-gradient(90deg, ${accent}, ${accent}cc)`,
                  boxShadow: `0 0 12px ${accent}66`,
                }} />
            </div>

            {/* Détail 3 critères */}
            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                { label: 'Jeux en commun', value: compatibility.details.gameOverlap, icon: '🎮' },
                { label: 'Genres partagés', value: compatibility.details.genreMatch, icon: '🎯' },
                { label: 'Goûts similaires', value: compatibility.details.ratingAffinity, icon: '⭐' },
              ].map((d) => (
                <div key={d.label} className="bg-slate-700/50 rounded-xl p-3 text-center">
                  <p className="text-lg mb-0.5">{d.icon}</p>
                  <p className="text-lg font-bold text-white">{d.value}%</p>
                  <p className="text-[10px] text-gray-400 leading-tight">{d.label}</p>
                </div>
              ))}
            </div>

            {/* Jeux partagés */}
            {compatibility.sharedGames.length > 0 && (
              <div>
                <p className="text-xs text-gray-400 mb-2">
                  {compatibility.sharedCount} jeu{compatibility.sharedCount > 1 ? 'x' : ''} en commun
                </p>
                <div className="flex gap-2 flex-wrap">
                  {compatibility.sharedGames.map((g) => {
                    const src = g.coverUrl ? (g.coverUrl.startsWith('//') ? 'https:' + g.coverUrl : g.coverUrl).replace('t_thumb', 't_cover_big') : null;
                    return (
                      <Link key={g.id} href={`/games/${g.id}`} title={g.title}>
                        {src
                          ? <img src={src} alt={g.title} className="w-10 h-14 object-cover rounded border border-slate-600 hover:border-slate-400 transition-colors" />
                          : <div className="w-10 h-14 bg-slate-700 rounded border border-slate-600 flex items-center justify-center text-lg">👾</div>
                        }
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}

            {compatibility.sharedCount === 0 && (
              <p className="text-xs text-gray-500 text-center py-2">Aucun jeu en commun pour l'instant.</p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Répartition par statut */}
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2">
              <span>📊</span> Bibliothèque
            </h2>
            {stats.total === 0 ? (
              <p className="text-gray-500 text-sm text-center py-4">Aucun jeu dans la bibliothèque.</p>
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
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${STATUS_COLORS[status]}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Top genres */}
          <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <h2 className="font-bold mb-4 flex items-center gap-2">
              <span>🎯</span> Genres favoris
            </h2>
            {topGenres.length === 0 ? (
              <p className="text-gray-500 text-sm text-center py-4">Pas encore de données.</p>
            ) : (
              <div className="space-y-3">
                {topGenres.map(({ genre, count }) => {
                  const pct = Math.round((count / maxGenreCount) * 100);
                  return (
                    <div key={genre}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-gray-300">{genre}</span>
                        <span className="text-gray-500">{count} jeu{count > 1 ? 'x' : ''}</span>
                      </div>
                      <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Listes publiques */}
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-bold text-lg">Listes de {displayName}</h2>
          <Link
            href={`/u/${user.username}/lists`}
            className="text-xs text-violet-400 hover:text-violet-300 transition-colors"
          >
            Voir toutes →
          </Link>
        </div>

        {/* Bibliothèque publique */}
        {entries.length > 0 && (
          <div>
            <h2 className="font-bold text-lg mb-4">Jeux de @{user.username}</h2>

            {/* Filtres par statut */}
            <div className="flex flex-wrap gap-2 mb-5">
              <button
                onClick={() => setActiveStatus(null)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  !activeStatus ? 'bg-blue-600 text-white' : 'bg-slate-700 text-gray-300 hover:bg-slate-600'
                }`}
              >
                Tous ({stats.total})
              </button>
              {STATUS_ORDER.map((status) => {
                const count = stats.byStatus[status] || 0;
                if (!count) return null;
                return (
                  <button
                    key={status}
                    onClick={() => setActiveStatus(status === activeStatus ? null : status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      activeStatus === status ? 'bg-blue-600 text-white' : 'bg-slate-700 text-gray-300 hover:bg-slate-600'
                    }`}
                  >
                    {STATUS_LABELS[status]} ({count})
                  </button>
                );
              })}
            </div>

            {/* Grille de jeux */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {filteredEntries.map((entry) => {
                const platforms = entry.game.platform ? shortPlatforms(entry.game.platform) : [];
                return (
                  <Link
                    key={entry.id}
                    href={`/games/${entry.game.id}`}
                    className="group relative rounded-xl overflow-hidden bg-slate-800 border border-slate-700 hover:border-slate-500 transition-all hover:scale-[1.03] shadow-md"
                  >
                    {/* Cover */}
                    <div className="aspect-[3/4] overflow-hidden">
                      <img
                        src={coverSrc(entry.game.coverUrl)}
                        alt={entry.game.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = '/placeholder-cover.jpg';
                        }}
                      />
                    </div>

                    {/* Overlay hover */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col justify-end p-2 gap-1">
                      <p className="text-white text-xs font-semibold line-clamp-2">{entry.game.title}</p>
                      {entry.rating && (
                        <p className="text-yellow-400 text-xs">⭐ {entry.rating}/10</p>
                      )}
                      {entry.playTime > 0 && (
                        <p className="text-gray-300 text-xs">⏱️ {formatMinutes(entry.playTime)}</p>
                      )}
                      {platforms.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {platforms.slice(0, 2).map((p) => (
                            <span key={p} className="text-[10px] bg-slate-700/80 text-gray-300 px-1.5 py-0.5 rounded">{p}</span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Badge statut */}
                    <div className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold text-white ${STATUS_COLORS[entry.status]}`}>
                      {STATUS_LABELS[entry.status]?.split(' ')[0]}
                    </div>

                    {/* Favori */}
                    {entry.isFavorite && (
                      <div className="absolute top-1.5 right-1.5 text-yellow-400 text-xs">♥</div>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        {entries.length === 0 && (
          <div className="text-center py-12">
            <p className="text-4xl mb-3">📭</p>
            <p className="text-gray-400">@{user.username} n'a pas encore de jeux dans sa bibliothèque.</p>
          </div>
        )}
      </div>
    </div>
  );
}
