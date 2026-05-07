'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { listsApi, GameListSummary } from '@/lib/api';

function coverSrc(url: string | null | undefined) {
  if (!url) return null;
  const fixed = url.startsWith('//') ? 'https:' + url : url;
  return fixed.replace('t_thumb', 't_cover_big');
}

function ListCard({ list }: { list: GameListSummary }) {
  const cover = coverSrc(list.items[0]?.game?.coverUrl);
  const count = list._count.items;
  return (
    <Link
      href={`/lists/${list.id}`}
      className="group bg-slate-800 border border-slate-700 hover:border-slate-500 rounded-2xl overflow-hidden transition-all flex flex-col"
    >
      <div className="relative h-32 bg-slate-700/50 overflow-hidden">
        {cover ? (
          <img src={cover} alt="" className="w-full h-full object-cover opacity-60 group-hover:opacity-80 group-hover:scale-105 transition-all duration-300" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-4xl text-slate-600">📋</div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-800 via-transparent to-transparent" />
      </div>
      <div className="p-4 flex-1 flex flex-col gap-1">
        <p className="font-bold text-white group-hover:text-violet-300 transition-colors line-clamp-1">{list.title}</p>
        {list.description && <p className="text-xs text-gray-400 line-clamp-2">{list.description}</p>}
        <p className="text-xs text-gray-500 mt-auto pt-2">{count} jeu{count !== 1 ? 'x' : ''}</p>
      </div>
    </Link>
  );
}

export default function UserListsPage() {
  const { username } = useParams<{ username: string }>();
  const [lists, setLists]     = useState<GameListSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(false);

  useEffect(() => {
    listsApi.getPublicLists(username)
      .then(setLists)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [username]);

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center gap-3 mb-6">
          <Link href={`/u/${username}`} className="text-gray-500 hover:text-gray-300 transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
              <path d="M19 12H5M12 19l-7-7 7-7"/>
            </svg>
          </Link>
          <div>
            <h1 className="text-2xl font-bold">Listes de @{username}</h1>
            <p className="text-sm text-gray-400 mt-0.5">{lists.length} liste{lists.length !== 1 ? 's' : ''} publique{lists.length !== 1 ? 's' : ''}</p>
          </div>
        </div>

        {loading && (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {!loading && error && (
          <p className="text-center text-gray-400 py-16">Impossible de charger les listes.</p>
        )}

        {!loading && !error && lists.length === 0 && (
          <div className="text-center py-20">
            <p className="text-4xl mb-3">📋</p>
            <p className="text-white font-semibold mb-1">Aucune liste publique</p>
            <p className="text-gray-400 text-sm">@{username} n'a pas encore créé de liste.</p>
          </div>
        )}

        {!loading && !error && lists.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {lists.map((list) => <ListCard key={list.id} list={list} />)}
          </div>
        )}
      </div>
    </div>
  );
}
