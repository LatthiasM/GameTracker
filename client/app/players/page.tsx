'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { usersApi, socialApi, getUser } from '@/lib/api';

// ─────────────────────────────────────────────────────────────────────────────

interface PlayerResult {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  accentColor: string | null;
  bio: string | null;
  level: number;
  _count: { library: number };
}

const DEFAULT_ACCENT = '#7c3aed';

function PlayerCard({
  player,
  myUsername,
}: {
  player: PlayerResult;
  myUsername: string | null;
}) {
  const accent      = player.accentColor || DEFAULT_ACCENT;
  const displayName = player.displayName || player.username;
  const isMe        = myUsername === player.username;

  const [following, setFollowing] = useState<boolean | null>(null);
  const [loading,   setLoading]   = useState(false);

  // Vérifie si on suit déjà ce joueur
  useEffect(() => {
    if (!myUsername || isMe) return;
    socialApi.isFollowing(player.username)
      .then((r: { following: boolean }) => setFollowing(r.following))
      .catch(() => {});
  }, [player.username, myUsername, isMe]);

  const toggleFollow = useCallback(async () => {
    if (!myUsername || loading) return;
    setLoading(true);
    try {
      if (following) {
        await socialApi.unfollow(player.username);
        setFollowing(false);
      } else {
        await socialApi.follow(player.username);
        setFollowing(true);
      }
    } catch { /* profil privé ou erreur réseau */ }
    finally { setLoading(false); }
  }, [following, loading, player.username, myUsername]);

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-4 flex items-center gap-4 hover:border-slate-600 transition-colors">
      {/* Avatar */}
      <Link href={`/u/${player.username}`} className="flex-shrink-0">
        {player.avatarUrl ? (
          <img
            src={player.avatarUrl}
            alt={displayName}
            className="w-12 h-12 rounded-full object-cover"
            style={{ boxShadow: `0 0 0 2px ${accent}` }}
          />
        ) : (
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold"
            style={{ background: `linear-gradient(135deg, ${accent}, #1e293b)`, boxShadow: `0 0 0 2px ${accent}` }}
          >
            {displayName[0].toUpperCase()}
          </div>
        )}
      </Link>

      {/* Infos */}
      <div className="flex-1 min-w-0">
        <Link href={`/u/${player.username}`} className="group">
          <p className="font-semibold text-white group-hover:underline truncate">
            {displayName}
            {isMe && <span className="ml-2 text-xs text-violet-400 font-normal">(toi)</span>}
          </p>
          <p className="text-xs text-gray-500">@{player.username}</p>
        </Link>
        {player.bio && (
          <p className="text-xs text-gray-400 mt-0.5 truncate">{player.bio}</p>
        )}
        <div className="flex items-center gap-3 mt-1">
          <span className="text-xs text-gray-500">
            <span className="text-yellow-400 font-bold">Niv.{player.level}</span>
          </span>
          <span className="text-gray-600 text-xs">·</span>
          <span className="text-xs text-gray-500">
            {player._count.library} jeu{player._count.library !== 1 ? 'x' : ''}
          </span>
        </div>
      </div>

      {/* Bouton follow */}
      {myUsername && !isMe && following !== null && (
        <button
          onClick={toggleFollow}
          disabled={loading}
          className={`flex-shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg transition-all ${
            following
              ? 'bg-slate-700 text-gray-300 hover:bg-red-900/40 hover:text-red-400 border border-slate-600'
              : 'text-white border border-transparent'
          }`}
          style={!following ? {
            background: `linear-gradient(135deg, ${accent}cc, ${accent}88)`,
            boxShadow: `0 0 12px ${accent}44`,
          } : {}}
        >
          {loading ? '…' : following ? 'Suivi ✓' : '+ Suivre'}
        </button>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function PlayersPage() {
  const me = getUser();

  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState<PlayerResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef    = useRef<HTMLInputElement>(null);

  // Focus auto
  useEffect(() => { inputRef.current?.focus(); }, []);

  // Recherche debouncée (300 ms)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const q = query.trim();
    if (!q) { setResults([]); setSearched(false); return; }

    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await usersApi.search(q);
        setResults(data);
        setSearched(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-2xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <Link href="/feed" className="text-gray-500 hover:text-gray-300 transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </Link>
          <div>
            <h1 className="text-2xl font-bold">Chercher des joueurs</h1>
            <p className="text-sm text-gray-400 mt-0.5">Trouve et suis d'autres passionnés</p>
          </div>
        </div>

        {/* Barre de recherche */}
        <div className="relative mb-6">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher par pseudo ou nom…"
            className="w-full bg-slate-800 border border-slate-600 focus:border-violet-500 rounded-xl pl-10 pr-10 py-3 text-white placeholder-gray-500 outline-none transition-colors text-sm"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 transition-colors text-lg leading-none"
            >
              ×
            </button>
          )}
        </div>

        {/* Loader */}
        {loading && (
          <div className="flex justify-center py-10">
            <div className="w-6 h-6 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Résultats */}
        {!loading && searched && results.length > 0 && (
          <div className="space-y-3">
            {results.map((player) => (
              <PlayerCard key={player.id} player={player} myUsername={me?.username ?? null} />
            ))}
          </div>
        )}

        {/* Aucun résultat */}
        {!loading && searched && results.length === 0 && (
          <div className="text-center py-16">
            <p className="text-4xl mb-3">🔍</p>
            <p className="text-white font-semibold mb-1">Aucun joueur trouvé</p>
            <p className="text-gray-400 text-sm">
              Essaie avec un autre pseudo ou nom d'affichage.
            </p>
          </div>
        )}

        {/* État initial */}
        {!loading && !searched && (
          <div className="text-center py-16 text-gray-600">
            <p className="text-4xl mb-3">👾</p>
            <p className="text-sm">Tape un pseudo pour commencer</p>
          </div>
        )}

      </div>
    </div>
  );
}
