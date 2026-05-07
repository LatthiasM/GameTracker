'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { listsApi, GameListSummary } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ListOwner {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  accentColor: string | null;
}

type ExploreList = GameListSummary & { user: ListOwner };

// ─── Helpers ──────────────────────────────────────────────────────────────────

function coverSrc(url: string | null | undefined) {
  if (!url) return null;
  const fixed = url.startsWith('//') ? 'https:' + url : url;
  return fixed.replace('t_thumb', 't_cover_big');
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const d = Math.floor(diff / 86400000);
  if (d < 1)  return 'aujourd\'hui';
  if (d < 7)  return `il y a ${d}j`;
  if (d < 30) return `il y a ${Math.floor(d / 7)}sem`;
  return new Date(dateStr).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
}

// ─── Carte liste ──────────────────────────────────────────────────────────────

function ExploreCard({ list }: { list: ExploreList }) {
  const router = useRouter();
  const cover  = coverSrc(list.items[0]?.game?.coverUrl);
  const count  = list._count.items;
  const accent = list.user.accentColor ?? '#7c3aed';
  const displayName = list.user.displayName || list.user.username;

  return (
    <Link
      href={`/lists/${list.id}`}
      className="group bg-slate-800 border border-slate-700 hover:border-violet-500/50 rounded-2xl overflow-hidden transition-all flex flex-col"
    >
      {/* Cover */}
      <div className="relative h-28 bg-slate-700/50 overflow-hidden flex-shrink-0">
        {cover ? (
          <img
            src={cover} alt=""
            className="w-full h-full object-cover opacity-50 group-hover:opacity-70 group-hover:scale-105 transition-all duration-300"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-3xl text-slate-600">📋</div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-800 via-slate-800/40 to-transparent" />
        <div className="absolute bottom-2 left-3">
          <span className="text-xs text-gray-400 font-medium">
            {count} jeu{count !== 1 ? 'x' : ''}
          </span>
        </div>
      </div>

      {/* Infos */}
      <div className="p-3 flex flex-col gap-2 flex-1">
        <p className="font-bold text-white group-hover:text-violet-300 transition-colors line-clamp-1 text-sm leading-snug">
          {list.title}
        </p>
        {list.description && (
          <p className="text-xs text-gray-400 line-clamp-2 leading-relaxed">{list.description}</p>
        )}

        {/* Créateur — bouton pour éviter le <a> imbriqué dans le <Link> parent */}
        <div className="flex items-center justify-between mt-auto pt-1">
          <button
            onClick={(e) => { e.preventDefault(); router.push(`/u/${list.user.username}`); }}
            className="flex items-center gap-1.5 hover:opacity-80 transition-opacity"
          >
            {list.user.avatarUrl ? (
              <img
                src={list.user.avatarUrl} alt=""
                className="w-5 h-5 rounded-full object-cover flex-shrink-0"
                style={{ boxShadow: `0 0 0 1.5px ${accent}` }}
              />
            ) : (
              <div
                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0"
                style={{ background: `linear-gradient(135deg, ${accent}, #1e293b)` }}
              >
                {displayName[0].toUpperCase()}
              </div>
            )}
            <span className="text-xs text-gray-500 hover:text-gray-300 transition-colors truncate max-w-[80px]">
              @{list.user.username}
            </span>
          </button>
          <div className="flex items-center gap-2">
            {((list as any)._count?.likes ?? 0) > 0 && (
              <span className="text-[10px] text-gray-500 flex items-center gap-0.5">
                <span className="text-red-400">♥</span> {(list as any)._count.likes}
              </span>
            )}
            <span className="text-[10px] text-gray-600">{timeAgo(list.updatedAt)}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ExplorePage() {
  const [query,    setQuery]    = useState('');
  const [results,  setResults]  = useState<ExploreList[]>([]);
  const [loading,  setLoading]  = useState(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef    = useRef<HTMLInputElement>(null);

  // Chargement initial (toutes les listes récentes)
  useEffect(() => {
    listsApi.explore()
      .then((data) => setResults(data as ExploreList[]))
      .catch(() => {})
      .finally(() => setLoading(false));
    inputRef.current?.focus();
  }, []);

  // Recherche debouncée 350 ms
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await listsApi.explore(query || undefined);
        setResults(data as ExploreList[]);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-5xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <Link href="/lists" className="text-gray-500 hover:text-gray-300 transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </Link>
          <div>
            <h1 className="text-2xl font-bold">Explorer les listes</h1>
            <p className="text-sm text-gray-400 mt-0.5">Toutes les listes publiques de la communauté</p>
          </div>
        </div>

        {/* Barre de recherche */}
        <div className="relative mb-8">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher par nom de liste, description ou pseudo du créateur…"
            className="w-full bg-slate-800 border border-slate-600 focus:border-violet-500 rounded-xl pl-10 pr-10 py-3.5 text-white placeholder-gray-500 outline-none transition-colors text-sm"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 transition-colors text-xl leading-none"
            >
              ×
            </button>
          )}
        </div>

        {/* Compteur */}
        {!loading && (
          <p className="text-xs text-gray-500 mb-4">
            {results.length === 0
              ? 'Aucun résultat'
              : query
                ? `${results.length} liste${results.length !== 1 ? 's' : ''} trouvée${results.length !== 1 ? 's' : ''}`
                : `${results.length} liste${results.length !== 1 ? 's' : ''} publique${results.length !== 1 ? 's' : ''}`}
          </p>
        )}

        {/* Loader */}
        {loading && (
          <div className="flex justify-center py-20">
            <div className="w-7 h-7 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Vide */}
        {!loading && results.length === 0 && (
          <div className="text-center py-20">
            <p className="text-4xl mb-3">🔍</p>
            <p className="text-white font-semibold mb-1">Aucune liste trouvée</p>
            <p className="text-gray-400 text-sm">
              {query
                ? 'Essaie avec un autre terme.'
                : 'Aucune liste publique pour le moment. Sois le premier !'}
            </p>
            {!query && (
              <Link href="/lists"
                className="inline-block mt-4 bg-violet-600 hover:bg-violet-500 text-white font-bold px-5 py-2.5 rounded-xl text-sm transition-colors">
                Créer une liste
              </Link>
            )}
          </div>
        )}

        {/* Grille */}
        {!loading && results.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {results.map((list) => (
              <ExploreCard key={list.id} list={list} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
