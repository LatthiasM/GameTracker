'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { listsApi, getUser, GameListSummary } from '@/lib/api';

// ─── Carte de liste ───────────────────────────────────────────────────────────

function coverSrc(url: string | null | undefined) {
  if (!url) return null;
  const fixed = url.startsWith('//') ? 'https:' + url : url;
  return fixed.replace('t_thumb', 't_cover_big');
}

function ListCard({
  list,
  onDelete,
}: {
  list: GameListSummary;
  onDelete: (id: string) => void;
}) {
  const cover = coverSrc(list.items[0]?.game?.coverUrl);
  const count = list._count.items;

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!confirm(`Supprimer la liste "${list.title}" ?`)) return;
    await listsApi.remove(list.id);
    onDelete(list.id);
  };

  return (
    <Link
      href={`/lists/${list.id}`}
      className="group bg-slate-800 border border-slate-700 hover:border-slate-500 rounded-2xl overflow-hidden transition-all flex flex-col"
    >
      {/* Cover / placeholder */}
      <div className="relative h-32 bg-slate-700/50 overflow-hidden">
        {cover ? (
          <img src={cover} alt="" className="w-full h-full object-cover opacity-60 group-hover:opacity-80 transition-opacity group-hover:scale-105 transition-transform duration-300" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-4xl text-slate-600">📋</div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-800 via-transparent to-transparent" />
        {!list.isPublic && (
          <span className="absolute top-2 right-2 text-xs bg-slate-900/80 text-gray-400 px-2 py-0.5 rounded-full border border-slate-600">
            🔒 Privée
          </span>
        )}
      </div>

      {/* Infos */}
      <div className="p-4 flex-1 flex flex-col gap-1">
        <p className="font-bold text-white group-hover:text-violet-300 transition-colors line-clamp-1">
          {list.title}
        </p>
        {list.description && (
          <p className="text-xs text-gray-400 line-clamp-2">{list.description}</p>
        )}
        <div className="flex items-center justify-between mt-auto pt-2">
          <span className="text-xs text-gray-500">{count} jeu{count !== 1 ? 'x' : ''}</span>
          <button
            onClick={handleDelete}
            className="text-xs text-gray-600 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100 px-2 py-1 rounded"
          >
            Supprimer
          </button>
        </div>
      </div>
    </Link>
  );
}

// ─── Modal création ───────────────────────────────────────────────────────────

function CreateModal({ onClose, onCreate }: {
  onClose: () => void;
  onCreate: (list: GameListSummary) => void;
}) {
  const [title, setTitle]       = useState('');
  const [desc, setDesc]         = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) { setError('Le titre est obligatoire'); return; }
    setLoading(true);
    try {
      const list = await listsApi.create(title.trim(), desc.trim() || undefined, isPublic);
      onCreate(list);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Erreur lors de la création');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold">Nouvelle liste</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300 text-xl leading-none">×</button>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Titre *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              placeholder="ex: Top 10 horreur, Indés à faire…"
              className="w-full bg-slate-700 border border-slate-600 focus:border-violet-500 rounded-xl px-4 py-2.5 text-white placeholder-gray-500 outline-none text-sm"
              autoFocus
            />
          </div>

          <div>
            <label className="text-xs text-gray-400 mb-1 block">Description <span className="text-gray-600">(optionnelle)</span></label>
            <textarea
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Décris ta liste…"
              className="w-full bg-slate-700 border border-slate-600 focus:border-violet-500 rounded-xl px-4 py-2.5 text-white placeholder-gray-500 outline-none resize-none text-sm"
            />
          </div>

          <label className="flex items-center gap-3 cursor-pointer select-none">
            <div
              onClick={() => setIsPublic((v) => !v)}
              className={`w-10 h-6 rounded-full transition-colors flex-shrink-0 relative ${isPublic ? 'bg-violet-600' : 'bg-slate-600'}`}
            >
              <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${isPublic ? 'translate-x-4.5' : 'translate-x-0.5'}`} />
            </div>
            <span className="text-sm text-gray-300">
              {isPublic ? '🌍 Liste publique' : '🔒 Liste privée'}
            </span>
          </label>

          {error && <p className="text-red-400 text-sm">{error}</p>}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose}
              className="flex-1 bg-slate-700 hover:bg-slate-600 text-gray-300 font-medium py-2.5 rounded-xl text-sm transition-colors">
              Annuler
            </button>
            <button type="submit" disabled={loading}
              className="flex-1 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-sm transition-colors">
              {loading ? 'Création…' : 'Créer la liste'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function MyListsPage() {
  const router = useRouter();
  const me = getUser();

  const [lists, setLists]     = useState<GameListSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => {
    if (!me) { router.push('/login'); return; }
    listsApi.getMyLists()
      .then(setLists)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line

  if (!me) return null;

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-4xl mx-auto px-4 py-8">

        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold">Mes listes</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              {lists.length} liste{lists.length !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/lists/explore"
              className="flex items-center gap-1.5 text-sm text-gray-400 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2.5 rounded-xl transition-all"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
              </svg>
              Explorer
            </Link>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 bg-violet-600 hover:bg-violet-500 text-white font-bold px-4 py-2.5 rounded-xl text-sm transition-colors"
              style={{ boxShadow: '0 0 20px rgba(124,58,237,0.4)' }}
            >
              <span className="text-base leading-none">＋</span>
              Nouvelle liste
            </button>
          </div>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Vide */}
        {!loading && lists.length === 0 && (
          <div className="text-center py-20">
            <p className="text-5xl mb-4">📋</p>
            <p className="text-xl font-bold mb-2">Aucune liste pour l'instant</p>
            <p className="text-gray-400 text-sm mb-6">
              Crée ta première liste — Top 10, wishlist, recommandations…
            </p>
            <button
              onClick={() => setShowCreate(true)}
              className="bg-violet-600 hover:bg-violet-500 text-white font-bold px-6 py-3 rounded-xl text-sm transition-colors"
            >
              Créer une liste
            </button>
          </div>
        )}

        {/* Grille */}
        {!loading && lists.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {lists.map((list) => (
              <ListCard
                key={list.id}
                list={list}
                onDelete={(id) => setLists((prev) => prev.filter((l) => l.id !== id))}
              />
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <CreateModal
          onClose={() => setShowCreate(false)}
          onCreate={(list) => setLists((prev) => [list, ...prev])}
        />
      )}
    </div>
  );
}
