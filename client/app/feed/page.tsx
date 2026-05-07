'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { socialApi, getUser } from '@/lib/api';

// ─────────────────────────────────────────────────────────────────────────────

interface FeedUser {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  accentColor: string | null;
}

interface FeedEvent {
  id: string;
  type: 'GAME_ADDED' | 'STATUS_CHANGED' | 'GAME_RATED' | 'BADGE_EARNED';
  gameId: number | null;
  gameTitle: string | null;
  coverUrl: string | null;
  payload: Record<string, any> | null;
  createdAt: string;
  user: FeedUser;
}

const STATUS_LABELS: Record<string, string> = {
  WISHLIST:       '📋 Wishlist',
  BACKLOG:        '📦 Backlog',
  PLAYING:        '🎮 En cours',
  COMPLETED:      '✅ Terminé',
  FULL_COMPLETED: '💎 Full complété',
  DROPPED:        '🚪 Abandonné',
};

const DEFAULT_ACCENT = '#7c3aed';

function coverSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  const fixed = url.startsWith('//') ? 'https:' + url : url;
  return fixed.replace('t_thumb', 't_cover_big');
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'à l\'instant';
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `il y a ${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7)  return `il y a ${d}j`;
  return new Date(dateStr).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function EventCard({ event }: { event: FeedEvent }) {
  const { user, type, gameTitle, coverUrl, payload, createdAt } = event;
  const accent = user.accentColor || DEFAULT_ACCENT;
  const displayName = user.displayName || user.username;
  const cover = coverSrc(coverUrl);

  const action = () => {
    if (type === 'GAME_ADDED')     return <span>a ajouté <strong className="text-white">{gameTitle}</strong> à sa bibliothèque</span>;
    if (type === 'STATUS_CHANGED') return <span>a passé <strong className="text-white">{gameTitle}</strong> en {STATUS_LABELS[payload?.status] ?? payload?.status}</span>;
    if (type === 'GAME_RATED')     return <span>a noté <strong className="text-white">{gameTitle}</strong> <span className="text-yellow-400 font-bold">⭐ {payload?.rating}/10</span></span>;
    if (type === 'BADGE_EARNED')   return <span>a débloqué le badge <strong className="text-white">{payload?.icon} {payload?.label}</strong></span>;
    return null;
  };

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 flex gap-4 hover:border-slate-600 transition-colors">
      {/* Avatar */}
      <Link href={`/u/${user.username}`} className="flex-shrink-0">
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt={displayName}
            className="w-10 h-10 rounded-full object-cover"
            style={{ boxShadow: `0 0 0 2px ${accent}` }} />
        ) : (
          <div className="w-10 h-10 rounded-full flex items-center justify-center text-base font-bold"
            style={{ background: `linear-gradient(135deg, ${accent}, #1e293b)`, boxShadow: `0 0 0 2px ${accent}` }}>
            {displayName[0].toUpperCase()}
          </div>
        )}
      </Link>

      {/* Contenu */}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-gray-300 leading-relaxed">
          <Link href={`/u/${user.username}`} className="font-semibold text-white hover:underline">
            {displayName}
          </Link>{' '}
          {action()}
        </p>
        <p className="text-xs text-gray-500 mt-1">{timeAgo(createdAt)}</p>
      </div>

      {/* Cover du jeu */}
      {cover && event.gameId && (
        <Link href={`/games/${event.gameId}`} className="flex-shrink-0">
          <img src={cover} alt={gameTitle ?? ''}
            className="w-12 h-16 object-cover rounded-lg border border-slate-600 hover:border-slate-400 transition-colors" />
        </Link>
      )}
    </div>
  );
}

// ─── Onglet générique ─────────────────────────────────────────────────────────

function FeedTab({
  fetchFn,
  emptyIcon,
  emptyTitle,
  emptyDesc,
  emptyAction,
}: {
  fetchFn: (cursor?: string) => Promise<{ events: FeedEvent[]; nextCursor: string | null }>;
  emptyIcon: string;
  emptyTitle: string;
  emptyDesc: string;
  emptyAction?: React.ReactNode;
}) {
  const [events, setEvents]           = useState<FeedEvent[]>([]);
  const [loading, setLoading]         = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor]   = useState<string | null>(null);
  const didFetch = useRef(false);

  useEffect(() => {
    if (didFetch.current) return;
    didFetch.current = true;
    fetchFn()
      .then((res) => {
        setEvents(res.events);
        setNextCursor(res.nextCursor);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchFn(nextCursor);
      setEvents((prev) => [...prev, ...res.events]);
      setNextCursor(res.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }, [fetchFn, nextCursor, loadingMore]);

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <p className="text-4xl animate-pulse">📡</p>
    </div>
  );

  if (events.length === 0) return (
    <div className="text-center py-20">
      <p className="text-5xl mb-4">{emptyIcon}</p>
      <p className="text-xl font-bold text-white mb-2">{emptyTitle}</p>
      <p className="text-gray-400 mb-6 text-sm max-w-xs mx-auto">{emptyDesc}</p>
      {emptyAction}
    </div>
  );

  return (
    <>
      <div className="space-y-3">
        {events.map((event) => (
          <EventCard key={event.id} event={event} />
        ))}
      </div>

      {nextCursor && (
        <div className="text-center mt-6">
          <button
            onClick={loadMore}
            disabled={loadingMore}
            className="bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-gray-300 font-medium px-6 py-2.5 rounded-xl text-sm transition-colors">
            {loadingMore ? 'Chargement…' : 'Voir plus'}
          </button>
        </div>
      )}
      {!nextCursor && (
        <p className="text-center text-gray-600 text-xs mt-6">— Fin du feed —</p>
      )}
    </>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

type Tab = 'follows' | 'discover';

export default function FeedPage() {
  const router   = useRouter();
  const me       = getUser();
  const [tab, setTab] = useState<Tab>('follows');

  useEffect(() => {
    if (!me) router.push('/login');
  }, []); // eslint-disable-line

  if (!me) return null;

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-2xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold">Fil d'activité</h1>
            <p className="text-sm text-gray-400 mt-0.5">Ce qui se passe dans la communauté</p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/lists/explore"
              className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-white transition-colors">
              📋 Listes
            </Link>
            <Link href="/players"
              className="flex items-center gap-1.5 text-sm text-violet-400 hover:text-violet-300 transition-colors font-medium">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
              </svg>
              Joueurs
            </Link>
          </div>
        </div>

        {/* Onglets */}
        <div className="flex gap-1 p-1 bg-slate-800 rounded-xl mb-6">
          {([
            { key: 'follows', label: '👥 Mes follows' },
            { key: 'discover', label: '🌍 Découverte' },
          ] as { key: Tab; label: string }[]).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-all ${
                tab === key
                  ? 'bg-violet-600 text-white shadow'
                  : 'text-gray-400 hover:text-white hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Contenu des onglets — montés tous les deux, masqués si inactif */}
        <div className={tab === 'follows' ? '' : 'hidden'}>
          <FeedTab
            fetchFn={socialApi.getFeed}
            emptyIcon="🌱"
            emptyTitle="Ton feed est vide"
            emptyDesc="Suis d'autres joueurs pour voir leur activité ici."
            emptyAction={
              <Link href="/players"
                className="inline-block bg-violet-600 hover:bg-violet-700 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-colors">
                🔍 Trouver des joueurs
              </Link>
            }
          />
        </div>

        <div className={tab === 'discover' ? '' : 'hidden'}>
          <FeedTab
            fetchFn={socialApi.getGlobalFeed}
            emptyIcon="🏜️"
            emptyTitle="Aucune activité récente"
            emptyDesc="La communauté est encore silencieuse. Ajoute des jeux pour démarrer !"
          />
        </div>

      </div>
    </div>
  );
}
