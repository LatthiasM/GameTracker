'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { listsApi, likesApi, getUser } from '@/lib/api';

// ─── Types ────────────────────────────────────────────────────────────────────

interface ListGame {
  id: number;
  title: string;
  coverUrl: string | null;
  platform: string | null;
}

interface ListItem {
  id: string;
  gameId: number;
  note: string | null;
  order: number;
  addedAt: string;
  game: ListGame;
}

interface ListOwner {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  accentColor: string | null;
}

interface GameListDetail {
  id: string;
  title: string;
  description: string | null;
  isPublic: boolean;
  slug: string;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
  user: ListOwner;
  items: ListItem[];
}

function coverSrc(url: string | null | undefined) {
  if (!url) return null;
  const fixed = url.startsWith('//') ? 'https:' + url : url;
  return fixed.replace('t_thumb', 't_cover_big');
}

// ─── Item de liste ────────────────────────────────────────────────────────────

function GameItem({
  item,
  rank,
  isOwner,
  isFirst,
  isLast,
  onRemove,
  onMoveUp,
  onMoveDown,
  onNoteChange,
}: {
  item: ListItem;
  rank: number;
  isOwner: boolean;
  isFirst: boolean;
  isLast: boolean;
  onRemove: (gameId: number) => void;
  onMoveUp: (gameId: number) => void;
  onMoveDown: (gameId: number) => void;
  onNoteChange: (gameId: number, note: string) => void;
}) {
  const [editNote, setEditNote]   = useState(false);
  const [note, setNote]           = useState(item.note ?? '');
  const [savingNote, setSavingNote] = useState(false);
  const cover = coverSrc(item.game.coverUrl);

  const saveNote = async () => {
    setSavingNote(true);
    try {
      await listsApi.updateItemNote(item.listId ?? '', item.gameId, note);
      onNoteChange(item.gameId, note);
      setEditNote(false);
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl flex gap-4 p-3 hover:border-slate-600 transition-colors group">
      {/* Rang */}
      <div className="flex-shrink-0 w-8 flex items-center justify-center">
        <span className="text-xl font-black text-slate-600 group-hover:text-slate-500 transition-colors">
          {rank}
        </span>
      </div>

      {/* Cover */}
      <Link href={`/games/${item.game.id}`} className="flex-shrink-0">
        {cover ? (
          <img src={cover} alt={item.game.title}
            className="w-12 h-16 object-cover rounded-lg border border-slate-600 hover:border-violet-500 transition-colors" />
        ) : (
          <div className="w-12 h-16 bg-slate-700 rounded-lg flex items-center justify-center text-xl border border-slate-600">👾</div>
        )}
      </Link>

      {/* Infos */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
        <Link href={`/games/${item.game.id}`}
          className="font-semibold text-white hover:text-violet-300 transition-colors line-clamp-1 text-sm">
          {item.game.title}
        </Link>

        {/* Note */}
        {!editNote && (
          <p className="text-xs text-gray-400 line-clamp-2">
            {item.note || (isOwner && <button onClick={() => setEditNote(true)} className="text-gray-600 hover:text-gray-400 italic">Ajouter une note…</button>)}
          </p>
        )}
        {isOwner && editNote && (
          <div className="flex gap-2 mt-1">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={280}
              placeholder="Ta note sur ce jeu…"
              className="flex-1 bg-slate-700 border border-slate-500 rounded-lg px-2 py-1 text-xs text-white outline-none focus:border-violet-500"
              autoFocus
              onKeyDown={(e) => { if (e.key === 'Enter') saveNote(); if (e.key === 'Escape') setEditNote(false); }}
            />
            <button onClick={saveNote} disabled={savingNote}
              className="text-xs bg-violet-600 hover:bg-violet-500 text-white px-2 py-1 rounded-lg">
              ✓
            </button>
            <button onClick={() => setEditNote(false)} className="text-xs text-gray-500 hover:text-gray-300 px-1">✕</button>
          </div>
        )}
        {isOwner && item.note && !editNote && (
          <button onClick={() => setEditNote(true)} className="text-[10px] text-gray-600 hover:text-gray-400 text-left mt-0.5">
            ✎ Modifier la note
          </button>
        )}
      </div>

      {/* Actions owner */}
      {isOwner && (
        <div className="flex-shrink-0 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button onClick={() => onMoveUp(item.gameId)} disabled={isFirst}
            className="p-1 text-gray-500 hover:text-white disabled:opacity-20 transition-colors text-xs leading-none">▲</button>
          <button onClick={() => onRemove(item.gameId)}
            className="p-1 text-gray-500 hover:text-red-400 transition-colors text-xs leading-none">✕</button>
          <button onClick={() => onMoveDown(item.gameId)} disabled={isLast}
            className="p-1 text-gray-500 hover:text-white disabled:opacity-20 transition-colors text-xs leading-none">▼</button>
        </div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function ListDetailPage() {
  const { id }  = useParams<{ id: string }>();
  const router  = useRouter();
  const me      = getUser();

  const [list, setList]         = useState<GameListDetail | null>(null);
  const [loading, setLoading]   = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [liked,     setLiked]     = useState(false);
  const [likeLoading, setLikeLoading] = useState(false);

  // Édition metadata
  const [editing, setEditing]       = useState(false);
  const [editTitle, setEditTitle]   = useState('');
  const [editDesc, setEditDesc]     = useState('');
  const [editPublic, setEditPublic] = useState(true);
  const [savingMeta, setSavingMeta] = useState(false);

  useEffect(() => {
    Promise.all([
      listsApi.getOne(id),
      likesApi.listStatus(id),
    ])
      .then(([data, likeStatus]: [GameListDetail, { liked: boolean; count: number }]) => {
        setList(data);
        setEditTitle(data.title);
        setEditDesc(data.description ?? '');
        setEditPublic(data.isPublic);
        setLiked(likeStatus.liked);
        setLikeCount(likeStatus.count);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [id]);

  const saveMeta = async () => {
    if (!list) return;
    setSavingMeta(true);
    try {
      await listsApi.update(list.id, { title: editTitle, description: editDesc, isPublic: editPublic });
      setList((prev) => prev ? { ...prev, title: editTitle, description: editDesc, isPublic: editPublic } : prev);
      setEditing(false);
    } finally {
      setSavingMeta(false);
    }
  };

  const removeItem = useCallback(async (gameId: number) => {
    if (!list) return;
    await listsApi.removeItem(list.id, gameId);
    setList((prev) => prev ? { ...prev, items: prev.items.filter((i) => i.gameId !== gameId) } : prev);
  }, [list]);

  const moveItem = useCallback(async (gameId: number, direction: 'up' | 'down') => {
    if (!list) return;
    const items = [...list.items];
    const idx   = items.findIndex((i) => i.gameId === gameId);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= items.length) return;
    [items[idx], items[swapIdx]] = [items[swapIdx], items[idx]];
    items.forEach((item, i) => { item.order = i; });
    setList((prev) => prev ? { ...prev, items } : prev);
    await listsApi.reorder(list.id, items.map((i) => i.gameId));
  }, [list]);

  const updateNote = useCallback((gameId: number, note: string) => {
    setList((prev) => prev ? {
      ...prev,
      items: prev.items.map((i) => i.gameId === gameId ? { ...i, note } : i),
    } : prev);
  }, []);

  const deleteList = async () => {
    if (!list || !confirm(`Supprimer la liste "${list.title}" ?`)) return;
    await listsApi.remove(list.id);
    router.push('/lists');
  };

  if (loading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (notFound || !list) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center text-gray-400">
      Liste introuvable ou privée.
    </div>
  );

  const accent = list.user.accentColor ?? '#7c3aed';

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-2xl mx-auto px-4 py-8">

        {/* Fil d'Ariane */}
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-6">
          {list.isOwner ? (
            <Link href="/lists" className="hover:text-gray-300 transition-colors">Mes listes</Link>
          ) : (
            <Link href={`/u/${list.user.username}`} className="hover:text-gray-300 transition-colors">
              @{list.user.username}
            </Link>
          )}
          <span>/</span>
          <span className="text-gray-300 font-medium truncate">{list.title}</span>
        </div>

        {/* Header liste */}
        {!editing ? (
          <div className="mb-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <h1 className="text-2xl font-bold">{list.title}</h1>
                  {!list.isPublic && (
                    <span className="text-xs bg-slate-700 text-gray-400 px-2 py-0.5 rounded-full border border-slate-600">🔒 Privée</span>
                  )}
                </div>
                {list.description && (
                  <p className="text-gray-400 text-sm mt-1">{list.description}</p>
                )}
                <div className="flex items-center gap-3 mt-3">
                  <Link href={`/u/${list.user.username}`} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
                    {list.user.avatarUrl ? (
                      <img src={list.user.avatarUrl} alt="" className="w-6 h-6 rounded-full object-cover"
                        style={{ boxShadow: `0 0 0 2px ${accent}` }} />
                    ) : (
                      <div className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold"
                        style={{ background: `linear-gradient(135deg, ${accent}, #1e293b)` }}>
                        {(list.user.displayName || list.user.username)[0].toUpperCase()}
                      </div>
                    )}
                    <span className="text-sm text-gray-400">
                      {list.user.displayName || list.user.username}
                    </span>
                  </Link>
                  <span className="text-gray-600 text-xs">·</span>
                  <span className="text-xs text-gray-500">{list.items.length} jeu{list.items.length !== 1 ? 'x' : ''}</span>
                  <span className="text-gray-600 text-xs">·</span>
                  <span className="text-xs text-gray-500">
                    {new Date(list.updatedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                {/* Bouton like — visible si connecté et pas propriétaire */}
                {me && !list.isOwner && (
                  <button
                    onClick={async () => {
                      if (likeLoading) return;
                      setLiked((v) => !v);
                      setLikeCount((v) => liked ? v - 1 : v + 1);
                      setLikeLoading(true);
                      try {
                        const res = await likesApi.toggleList(list.id);
                        setLiked(res.liked);
                        setLikeCount(res.count);
                      } catch {
                        setLiked(liked);
                        setLikeCount(likeCount);
                      } finally { setLikeLoading(false); }
                    }}
                    className={`flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border transition-all ${
                      liked
                        ? 'bg-red-500/15 border-red-500/40 text-red-400'
                        : 'border-slate-600 text-gray-500 hover:border-red-500/40 hover:text-red-400'
                    }`}
                  >
                    <span className={`text-base leading-none transition-transform ${liked ? 'scale-110' : ''}`}>
                      {liked ? '♥' : '♡'}
                    </span>
                    {likeCount > 0 && <span>{likeCount}</span>}
                  </button>
                )}
                {/* Compteur seul si proprio ou non connecté */}
                {(!me || list.isOwner) && likeCount > 0 && (
                  <span className="text-sm text-gray-500 flex items-center gap-1">
                    <span className="text-red-400">♥</span> {likeCount}
                  </span>
                )}

                {list.isOwner && (
                  <>
                    <button onClick={() => setEditing(true)}
                      className="text-xs bg-slate-700 hover:bg-slate-600 text-gray-300 px-3 py-1.5 rounded-lg transition-colors">
                      ✎ Modifier
                    </button>
                    <button onClick={deleteList}
                      className="text-xs text-gray-600 hover:text-red-400 hover:bg-red-900/20 px-3 py-1.5 rounded-lg transition-colors">
                      Supprimer
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Formulaire d'édition inline */
          <div className="mb-6 bg-slate-800 border border-slate-700 rounded-2xl p-5 flex flex-col gap-4">
            <input
              type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)}
              maxLength={100}
              className="bg-slate-700 border border-slate-600 focus:border-violet-500 rounded-xl px-4 py-2.5 text-white outline-none text-sm font-semibold"
            />
            <textarea
              value={editDesc} onChange={(e) => setEditDesc(e.target.value)}
              maxLength={500} rows={2}
              placeholder="Description (optionnelle)"
              className="bg-slate-700 border border-slate-600 focus:border-violet-500 rounded-xl px-4 py-2.5 text-white outline-none resize-none text-sm"
            />
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <div onClick={() => setEditPublic((v) => !v)}
                className={`w-10 h-6 rounded-full transition-colors flex-shrink-0 relative ${editPublic ? 'bg-violet-600' : 'bg-slate-600'}`}>
                <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${editPublic ? 'translate-x-4' : 'translate-x-0.5'}`} />
              </div>
              <span className="text-sm text-gray-300">{editPublic ? '🌍 Publique' : '🔒 Privée'}</span>
            </label>
            <div className="flex gap-3">
              <button onClick={() => setEditing(false)}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-gray-300 py-2 rounded-xl text-sm transition-colors">
                Annuler
              </button>
              <button onClick={saveMeta} disabled={savingMeta}
                className="flex-1 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-bold py-2 rounded-xl text-sm transition-colors">
                {savingMeta ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        )}

        {/* Items */}
        {list.items.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-4xl mb-3">🎮</p>
            <p className="text-white font-semibold mb-1">Liste vide</p>
            <p className="text-gray-400 text-sm">
              {list.isOwner
                ? 'Ajoute des jeux depuis leurs pages dédiées.'
                : 'Cette liste ne contient encore aucun jeu.'}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {list.items.map((item, idx) => (
              <GameItem
                key={item.id}
                item={{ ...item, listId: list.id } as any}
                rank={idx + 1}
                isOwner={list.isOwner}
                isFirst={idx === 0}
                isLast={idx === list.items.length - 1}
                onRemove={removeItem}
                onMoveUp={(gid) => moveItem(gid, 'up')}
                onMoveDown={(gid) => moveItem(gid, 'down')}
                onNoteChange={updateNote}
              />
            ))}
          </div>
        )}

        {list.isOwner && list.items.length > 0 && (
          <p className="text-center text-xs text-gray-600 mt-6">
            Utilise les flèches ▲▼ pour réordonner · Survole un jeu pour voir les contrôles
          </p>
        )}
      </div>
    </div>
  );
}
