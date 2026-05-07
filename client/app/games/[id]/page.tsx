'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { gamesApi, libraryApi, listsApi, likesApi, commentsApi, socialApi, Comment, GameTag, getUser, formatMinutes, STATUS_LABELS, STATUS_COLORS, GameListSummary } from '@/lib/api';

// ─── Types locaux ─────────────────────────────────────────────────────────────

type GameStats = {
  totalPlayers: number; byStatus: Record<string, number>;
  completionRate: number; avgRating: number | null;
  avgPlayTime: number | null; reviewCount: number;
};

type FriendEntry = {
  user: { id: string; username: string; displayName: string | null; avatarUrl: string | null; accentColor: string | null };
  status: string; rating: number | null; playTime: number;
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface Platform { id: number; name: string }

interface Deal {
  storeId: string; storeName: string;
  salePrice: string; normalPrice: string;
  savings: number; dealUrl: string;
}

interface Website { category: number; url: string }

interface GameDetail {
  id: number;
  title: string;
  coverUrl: string | null;
  summary: string | null;
  genres: string[];
  developer: string | null;
  publisher: string | null;
  platform: string;
  platforms: Platform[];
  releaseYear: number | null;
  releaseDate: string | null;   // ISO "YYYY-MM-DD"
  totalRating: number | null;
  totalRatingCount: number;
  screenshots: string[];
  videos: string[];
  similarGames: { id: number; name: string; coverUrl: string | null }[];
  timeToBeatMain: number | null;
  timeToBeatSides: number | null;
  timeToBeatCompletionist: number | null;
  websites: Website[];
  steamAppId: string | null;
  deals: Deal[];
  openCritic: { score: number | null; pct: number | null; numReviews: number; url: string | null } | null;
}

interface Review {
  id: string;
  rating: number;
  body: string | null;
  hasSpoiler: boolean;
  createdAt: string;
  commentCount: number;
  user: { id: string; username: string; avatarUrl: string | null };
  likeCount?: number;
  likedByMe?: boolean;
}

// ─── Like button ─────────────────────────────────────────────────────────────

interface Liker {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  accentColor: string | null;
}

function LikeButton({ count, liked, onToggle, reviewId, readOnly = false }: {
  count: number;
  liked: boolean;
  onToggle: () => Promise<void>;
  reviewId?: string;
  readOnly?: boolean;
}) {
  const [optimisticLiked, setOptimisticLiked] = useState(liked);
  const [optimisticCount, setOptimisticCount] = useState(count);
  const [loading, setLoading] = useState(false);

  // Likers popover
  const [likersOpen,    setLikersOpen]    = useState(false);
  const [likers,        setLikers]        = useState<Liker[]>([]);
  const [likersLoading, setLikersLoading] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Sync si les props changent (rechargement)
  useEffect(() => { setOptimisticLiked(liked); setOptimisticCount(count); }, [liked, count]);

  // Ferme le popover au clic extérieur
  useEffect(() => {
    if (!likersOpen) return;
    const handler = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setLikersOpen(false);
      }
    };
    const t = setTimeout(() => document.addEventListener('mousedown', handler), 50);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', handler); };
  }, [likersOpen]);

  const handleHeartClick = async () => {
    if (loading) return;
    setOptimisticLiked((v) => !v);
    setOptimisticCount((v) => optimisticLiked ? v - 1 : v + 1);
    setLoading(true);
    try { await onToggle(); }
    catch { setOptimisticLiked(liked); setOptimisticCount(count); }
    finally { setLoading(false); }
  };

  const handleCountClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!reviewId || optimisticCount === 0) return;
    if (likersOpen) { setLikersOpen(false); return; }
    setLikersOpen(true);
    if (likers.length > 0) return; // déjà chargé
    setLikersLoading(true);
    try {
      const data = await likesApi.reviewLikers(reviewId);
      setLikers(data);
    } catch { /* ignore */ }
    finally { setLikersLoading(false); }
  };

  return (
    <div className="relative flex items-center" ref={popoverRef}>
      {/* Bouton cœur (masqué en readOnly) */}
      {!readOnly && (
        <button
          onClick={handleHeartClick}
          disabled={loading}
          className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border transition-all ${
            optimisticLiked
              ? 'bg-red-500/15 border-red-500/40 text-red-400'
              : 'border-slate-600 text-gray-500 hover:border-red-500/40 hover:text-red-400'
          }`}
        >
          <span className={`text-sm leading-none transition-transform ${optimisticLiked ? 'scale-110' : ''}`}>
            {optimisticLiked ? '♥' : '♡'}
          </span>
        </button>
      )}

      {/* Compteur cliquable (si des likes existent) */}
      {optimisticCount > 0 && (
        <button
          onClick={handleCountClick}
          className={`text-xs tabular-nums transition-colors hover:text-pink-400 ${readOnly ? 'flex items-center gap-1 text-gray-500 px-2 py-1 rounded-full border border-slate-700 hover:border-pink-500/40' : 'ml-1 text-gray-400'}`}
          title="Voir qui a liké"
        >
          {readOnly && <span className="text-red-400/70 leading-none">♥</span>}
          {optimisticCount}
        </button>
      )}

      {/* Popover likers */}
      {likersOpen && reviewId && (
        <div className="absolute bottom-full right-0 mb-2 z-50 bg-slate-800 border border-slate-700 rounded-2xl shadow-2xl shadow-black/60 p-3 min-w-[200px] max-w-[260px]">
          <p className="text-[10px] text-gray-500 uppercase tracking-wider mb-2 px-1">Likes ({optimisticCount})</p>
          {likersLoading ? (
            <div className="flex justify-center py-3">
              <div className="w-5 h-5 border-2 border-pink-400 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : likers.length === 0 ? (
            <p className="text-xs text-gray-500 px-1 py-2">Aucun like pour l&apos;instant.</p>
          ) : (
            <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
              {likers.map((u) => (
                <Link
                  key={u.id}
                  href={`/u/${u.username}`}
                  onClick={() => setLikersOpen(false)}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-slate-700/60 transition-colors"
                >
                  {u.avatarUrl ? (
                    <img src={u.avatarUrl} alt="" className="w-6 h-6 rounded-full object-cover flex-shrink-0" />
                  ) : (
                    <div
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white flex-shrink-0"
                      style={{ background: u.accentColor ?? 'linear-gradient(135deg,#6366f1,#a855f7)' }}
                    >
                      {u.username[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate leading-tight">
                      {u.displayName ?? u.username}
                    </p>
                    <p className="text-[10px] text-gray-500 truncate leading-tight">@{u.username}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Platform badge mapping (30+ consoles) ────────────────────────────────────

type BadgeDef = { short: string; tw: string };

const PLATFORM_BADGE_MAP: [string, BadgeDef][] = [
  // PC
  ['pc (microsoft windows)', { short: 'PC',        tw: 'bg-blue-700' }],
  ['windows',                { short: 'PC',        tw: 'bg-blue-700' }],
  ['mac',                    { short: 'Mac',       tw: 'bg-gray-500' }],
  ['linux',                  { short: 'Linux',     tw: 'bg-orange-600' }],
  // PlayStation
  ['playstation 5',          { short: 'PS5',       tw: 'bg-blue-500' }],
  ['playstation 4',          { short: 'PS4',       tw: 'bg-blue-600' }],
  ['playstation 3',          { short: 'PS3',       tw: 'bg-blue-700' }],
  ['playstation 2',          { short: 'PS2',       tw: 'bg-indigo-600' }],
  ['playstation portable',   { short: 'PSP',       tw: 'bg-cyan-700' }],
  ['playstation vita',       { short: 'Vita',      tw: 'bg-cyan-600' }],
  ['playstation',            { short: 'PS1',       tw: 'bg-indigo-500' }],
  // Xbox
  ['xbox series x|s',        { short: 'Series X',  tw: 'bg-green-700' }],
  ['xbox one',               { short: 'Xbox One',  tw: 'bg-green-600' }],
  ['xbox 360',               { short: 'X360',      tw: 'bg-green-500' }],
  ['xbox',                   { short: 'Xbox',      tw: 'bg-green-800' }],
  // Nintendo
  ['nintendo switch',        { short: 'Switch',    tw: 'bg-red-600' }],
  ['wii u',                  { short: 'Wii U',     tw: 'bg-sky-600' }],
  ['wii',                    { short: 'Wii',       tw: 'bg-sky-500' }],
  ['new nintendo 3ds',       { short: 'N3DS',      tw: 'bg-red-400' }],
  ['nintendo 3ds',           { short: '3DS',       tw: 'bg-red-500' }],
  ['nintendo ds',            { short: 'DS',        tw: 'bg-red-400' }],
  ['game boy advance',       { short: 'GBA',       tw: 'bg-purple-600' }],
  ['game boy color',         { short: 'GBC',       tw: 'bg-purple-500' }],
  ['game boy',               { short: 'GB',        tw: 'bg-purple-700' }],
  ['virtual boy',            { short: 'VB',        tw: 'bg-red-900' }],
  ['nintendo 64',            { short: 'N64',       tw: 'bg-red-800' }],
  ['gamecube',               { short: 'GCN',       tw: 'bg-violet-600' }],
  ['super nintendo',         { short: 'SNES',      tw: 'bg-violet-700' }],
  ['nintendo entertainment', { short: 'NES',       tw: 'bg-slate-600' }],
  // Sega
  ['sega dreamcast',         { short: 'Dreamcast', tw: 'bg-orange-600' }],
  ['sega saturn',            { short: 'Saturn',    tw: 'bg-gray-600' }],
  ['sega mega drive',        { short: 'Mega Drive',tw: 'bg-blue-800' }],
  ['sega 32x',               { short: '32X',       tw: 'bg-blue-900' }],
  ['sega game gear',         { short: 'Game Gear', tw: 'bg-slate-700' }],
  ['sega cd',                { short: 'Sega CD',   tw: 'bg-slate-800' }],
  // Mobile / Autres
  ['android',                { short: 'Android',   tw: 'bg-teal-600' }],
  ['ios',                    { short: 'iOS',       tw: 'bg-zinc-500' }],
  ['arcade',                 { short: 'Arcade',    tw: 'bg-yellow-700' }],
];

function getPlatformBadge(name: string): BadgeDef {
  const lower = name.toLowerCase();
  for (const [key, def] of PLATFORM_BADGE_MAP) {
    if (lower.includes(key)) return def;
  }
  return { short: name.slice(0, 8), tw: 'bg-slate-600' };
}

function PlatformBadge({ name }: { name: string }) {
  const { short, tw } = getPlatformBadge(name);
  return (
    <span className={`${tw} text-white text-xs font-semibold px-2 py-0.5 rounded-md`}>
      {short}
    </span>
  );
}

// ─── IGDB Website categories → label + icône ─────────────────────────────────

const WEBSITE_META: Record<number, { label: string; icon: string; color: string }> = {
  1:  { label: 'Site officiel',  icon: '🌐', color: 'text-blue-400' },
  2:  { label: 'Fandom Wiki',    icon: '📖', color: 'text-yellow-400' },
  3:  { label: 'Wikipedia',      icon: '📚', color: 'text-gray-300' },
  5:  { label: 'Twitter / X',    icon: '𝕏',  color: 'text-sky-400' },
  9:  { label: 'YouTube',        icon: '▶️', color: 'text-red-400' },
  13: { label: 'Steam',          icon: '🎮', color: 'text-blue-300' },
  16: { label: 'Epic Games',     icon: '🛒', color: 'text-white' },
  17: { label: 'GOG',            icon: '🛒', color: 'text-purple-400' },
  18: { label: 'Reddit',         icon: '💬', color: 'text-orange-400' },
  19: { label: 'Itch.io',        icon: '🕹️', color: 'text-pink-400' },
};

// ─── CheapShark store colors ──────────────────────────────────────────────────

const STORE_COLORS: Record<string, string> = {
  'Steam':       'bg-[#1b2838] border-[#2a475e]',
  'GOG':         'bg-purple-900 border-purple-700',
  'Epic Games':  'bg-slate-900 border-slate-600',
  'Humble Store':'bg-orange-900 border-orange-700',
  'Fanatical':   'bg-red-900 border-red-700',
  'Itch.io':     'bg-pink-900 border-pink-700',
};
function storeColor(name: string) {
  return STORE_COLORS[name] || 'bg-slate-800 border-slate-600';
}

// ─── Helpers date de sortie ───────────────────────────────────────────────────

function formatReleaseDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso + 'T12:00:00Z');
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function ReleaseBadge({ date, year }: { date: string | null; year: number | null }) {
  if (!date && !year) return null;
  const isUpcoming = date ? new Date(date + 'T12:00:00Z') > new Date() : false;
  const label = date ? formatReleaseDate(date) : String(year);
  return (
    <span className={`flex items-center gap-1 ${isUpcoming ? 'text-amber-400' : 'text-gray-400'}`}>
      📅 {isUpcoming ? <span className="font-semibold">Prévu le {label}</span> : label}
    </span>
  );
}

// ─── Report review button ─────────────────────────────────────────────────────

function ReportReviewButton({ reviewId }: { reviewId: string }) {
  const [open, setOpen]     = useState(false);
  const [reason, setReason] = useState('');
  const [sent, setSent]     = useState(false);

  const send = async () => {
    if (!reason.trim()) return;
    await commentsApi.report('REVIEW', reviewId, reason.trim());
    setSent(true);
    setTimeout(() => { setOpen(false); setReason(''); setSent(false); }, 1500);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="text-[11px] text-gray-600 hover:text-orange-400 transition-colors px-1"
        title="Signaler cette review"
      >
        🚩
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-5 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-sm mb-3">🚩 Signaler cette review</h3>
            {sent ? (
              <p className="text-green-400 text-sm text-center py-2">✅ Merci pour le signalement !</p>
            ) : (
              <>
                <textarea
                  autoFocus value={reason} onChange={(e) => setReason(e.target.value)}
                  rows={3} maxLength={280} placeholder="Décris le problème…"
                  className="w-full bg-slate-700 border border-slate-600 rounded-xl px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500 resize-none mb-3"
                />
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setOpen(false)} className="text-sm text-gray-400 hover:text-white px-3 py-1.5 rounded-lg">Annuler</button>
                  <button onClick={send} disabled={!reason.trim()}
                    className="text-sm bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-semibold px-4 py-1.5 rounded-xl transition-colors">
                    Envoyer
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ─── Render @mentions as links ────────────────────────────────────────────────

function renderWithMentions(text: string) {
  const parts = text.split(/(@[a-zA-Z0-9_]+)/g);
  return parts.map((part, i) =>
    part.startsWith('@') ? (
      <Link key={i} href={`/u/${part.slice(1)}`} className="text-violet-400 hover:underline font-medium">
        {part}
      </Link>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

// ─── CommentSection ───────────────────────────────────────────────────────────

function CommentSection({ reviewId, initialCount, currentUserId }: {
  reviewId: string;
  initialCount: number;
  currentUserId?: string;
}) {
  const [open, setOpen]                       = useState(false);
  const [comments, setComments]               = useState<Comment[]>([]);
  const [loaded, setLoaded]                   = useState(false);
  const [loading, setLoading]                 = useState(false);
  const [count, setCount]                     = useState(initialCount);
  const [newBody, setNewBody]                 = useState('');
  const [submitting, setSubmitting]           = useState(false);
  const [replyingTo, setReplyingTo]           = useState<{ id: string; username: string } | null>(null);
  const [replyBody, setReplyBody]             = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [reportTarget, setReportTarget]       = useState<{ type: 'REVIEW' | 'COMMENT'; id: string } | null>(null);
  const [reportReason, setReportReason]       = useState('');
  const [reportSent, setReportSent]           = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const load = async () => {
    if (loaded) return;
    setLoading(true);
    try {
      const data = await commentsApi.getComments(reviewId);
      setComments(data);
      setLoaded(true);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  };

  const toggle = () => {
    setOpen((v) => {
      if (!v) load();
      return !v;
    });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBody.trim() || !currentUserId) return;
    setSubmitting(true);
    try {
      const c = await commentsApi.addComment(reviewId, newBody.trim());
      setComments((prev) => [...prev, c]);
      setCount((n) => n + 1);
      setNewBody('');
    } catch { /* ignore */ }
    finally { setSubmitting(false); }
  };

  const submitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyBody.trim() || !replyingTo || !currentUserId) return;
    setReplySubmitting(true);
    try {
      const c = await commentsApi.addComment(reviewId, replyBody.trim(), replyingTo.id);
      setComments((prev) => prev.map((cm) =>
        cm.id === replyingTo.id
          ? { ...cm, replies: [...(cm.replies ?? []), c] }
          : cm
      ));
      setCount((n) => n + 1);
      setReplyBody('');
      setReplyingTo(null);
    } catch { /* ignore */ }
    finally { setReplySubmitting(false); }
  };

  const deleteComment = async (commentId: string, parentId: string | null) => {
    if (!confirm('Supprimer ce commentaire ?')) return;
    try {
      await commentsApi.deleteComment(commentId);
      if (parentId) {
        setComments((prev) => prev.map((cm) =>
          cm.id === parentId
            ? { ...cm, replies: (cm.replies ?? []).filter((r) => r.id !== commentId) }
            : cm
        ));
      } else {
        const deleted = comments.find((c) => c.id === commentId);
        const replyCount = deleted?.replies?.length ?? 0;
        setComments((prev) => prev.filter((c) => c.id !== commentId));
        setCount((n) => n - 1 - replyCount);
        return;
      }
      setCount((n) => n - 1);
    } catch { /* ignore */ }
  };

  const toggleLike = async (commentId: string, parentId: string | null) => {
    if (!currentUserId) return;
    try {
      const res = await commentsApi.toggleLike(commentId);
      const update = (c: Comment) =>
        c.id === commentId ? { ...c, likeCount: res.count, likedByMe: res.liked } : c;
      if (parentId) {
        setComments((prev) => prev.map((cm) =>
          cm.id === parentId ? { ...cm, replies: (cm.replies ?? []).map(update) } : cm
        ));
      } else {
        setComments((prev) => prev.map(update));
      }
    } catch { /* ignore */ }
  };

  const sendReport = async () => {
    if (!reportTarget || !reportReason.trim()) return;
    try {
      await commentsApi.report(reportTarget.type, reportTarget.id, reportReason.trim());
      setReportSent(true);
      setTimeout(() => { setReportTarget(null); setReportReason(''); setReportSent(false); }, 1500);
    } catch { /* ignore */ }
  };

  const CommentRow = ({ c, parentId }: { c: Comment & { likedByMe?: boolean }; parentId: string | null }) => (
    <div className={`flex gap-2.5 ${parentId ? 'ml-8 mt-2' : ''}`}>
      {/* Avatar */}
      <Link href={`/u/${c.user.username}`} className="flex-shrink-0 mt-0.5">
        {c.user.avatarUrl ? (
          <img src={c.user.avatarUrl} alt="" className="w-6 h-6 rounded-full object-cover" />
        ) : (
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
            style={{ background: c.user.accentColor ?? 'linear-gradient(135deg,#6366f1,#a855f7)' }}
          >
            {c.user.username[0].toUpperCase()}
          </div>
        )}
      </Link>

      <div className="flex-1 min-w-0">
        {/* Header */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <Link href={`/u/${c.user.username}`} className="text-xs font-semibold text-gray-300 hover:text-white transition-colors">
            {c.user.displayName ?? c.user.username}
          </Link>
          <span className="text-[10px] text-gray-600">
            {new Date(c.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
          </span>
        </div>

        {/* Body */}
        <p className="text-sm text-gray-300 leading-relaxed mt-0.5">
          {renderWithMentions(c.body)}
        </p>

        {/* Actions */}
        <div className="flex items-center gap-3 mt-1.5">
          {/* Like */}
          <button
            onClick={() => toggleLike(c.id, parentId)}
            className={`flex items-center gap-1 text-[11px] transition-colors ${c.likedByMe ? 'text-pink-400' : 'text-gray-600 hover:text-pink-400'}`}
          >
            {c.likedByMe ? '♥' : '♡'}
            {c.likeCount > 0 && <span>{c.likeCount}</span>}
          </button>

          {/* Répondre (top-level seulement) */}
          {!parentId && currentUserId && (
            <button
              onClick={() => { setReplyingTo(replyingTo?.id === c.id ? null : { id: c.id, username: c.user.username }); setReplyBody(''); }}
              className="text-[11px] text-gray-600 hover:text-blue-400 transition-colors"
            >
              Répondre
            </button>
          )}

          {/* Supprimer (owner) */}
          {currentUserId === c.user.id && (
            <button
              onClick={() => deleteComment(c.id, parentId)}
              className="text-[11px] text-gray-600 hover:text-red-400 transition-colors"
            >
              Supprimer
            </button>
          )}

          {/* Signaler */}
          {currentUserId && currentUserId !== c.user.id && (
            <button
              onClick={() => setReportTarget({ type: 'COMMENT', id: c.id })}
              className="text-[11px] text-gray-600 hover:text-orange-400 transition-colors"
            >
              Signaler
            </button>
          )}
        </div>

        {/* Inline reply form */}
        {replyingTo?.id === c.id && (
          <form onSubmit={submitReply} className="flex gap-2 mt-2">
            <input
              autoFocus
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder={`Répondre à @${c.user.username}…`}
              maxLength={500}
              className="flex-1 bg-slate-700/60 border border-slate-600 rounded-xl px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-violet-500 transition-colors"
            />
            <button
              type="submit"
              disabled={replySubmitting || !replyBody.trim()}
              className="text-xs bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-semibold px-3 py-1.5 rounded-xl transition-colors"
            >
              {replySubmitting ? '…' : 'Envoyer'}
            </button>
          </form>
        )}
      </div>
    </div>
  );

  return (
    <div className="mt-2 border-t border-slate-700/40 pt-2">
      {/* Toggle */}
      <button
        onClick={toggle}
        className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-300 transition-colors py-1"
      >
        <span>{open ? '▾' : '▸'}</span>
        <span>{count > 0 ? `${count} commentaire${count > 1 ? 's' : ''}` : 'Commenter'}</span>
      </button>

      {open && (
        <div className="mt-3 flex flex-col gap-3">
          {/* Liste de commentaires */}
          {loading ? (
            <div className="flex justify-center py-4">
              <div className="w-4 h-4 border-2 border-violet-400 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : comments.length === 0 ? (
            <p className="text-xs text-gray-600 py-1">Aucun commentaire. Sois le premier !</p>
          ) : (
            <div className="flex flex-col gap-3">
              {comments.map((c) => (
                <div key={c.id}>
                  <CommentRow c={c} parentId={null} />
                  {(c.replies ?? []).map((r) => (
                    <CommentRow key={r.id} c={r} parentId={c.id} />
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* Formulaire nouveau commentaire */}
          {currentUserId ? (
            <form onSubmit={submit} className="flex gap-2 mt-1">
              <textarea
                ref={inputRef}
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                rows={1}
                maxLength={500}
                placeholder="Ajouter un commentaire… (@mentions supportées)"
                className="flex-1 bg-slate-700/60 border border-slate-600 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-violet-500 transition-colors resize-none"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(e as any); } }}
              />
              <button
                type="submit"
                disabled={submitting || !newBody.trim()}
                className="self-end text-xs bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white font-semibold px-3 py-2 rounded-xl transition-colors"
              >
                {submitting ? '…' : 'Envoyer'}
              </button>
            </form>
          ) : (
            <Link href="/login" className="text-xs text-blue-400 hover:underline">
              Connecte-toi pour commenter
            </Link>
          )}
        </div>
      )}

      {/* Modal signalement */}
      {reportTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setReportTarget(null)}>
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-5 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-bold text-sm mb-3">🚩 Signaler ce contenu</h3>
            {reportSent ? (
              <p className="text-green-400 text-sm text-center py-2">✅ Signalement envoyé, merci !</p>
            ) : (
              <>
                <textarea
                  autoFocus
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  rows={3}
                  maxLength={280}
                  placeholder="Décris le problème…"
                  className="w-full bg-slate-700 border border-slate-600 rounded-xl px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-red-500 resize-none mb-3"
                />
                <div className="flex gap-2 justify-end">
                  <button onClick={() => setReportTarget(null)} className="text-sm text-gray-400 hover:text-white px-3 py-1.5 rounded-lg transition-colors">
                    Annuler
                  </button>
                  <button
                    onClick={sendReport}
                    disabled={!reportReason.trim()}
                    className="text-sm bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-semibold px-4 py-1.5 rounded-xl transition-colors"
                  >
                    Envoyer
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sections helper ──────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
      <h3 className="font-bold text-sm text-gray-400 uppercase tracking-wider mb-4">{title}</h3>
      {children}
    </section>
  );
}

// ─── Status options for the dropdown ─────────────────────────────────────────

const STATUS_KEYS = ['WISHLIST', 'BACKLOG', 'PLAYING', 'COMPLETED', 'DROPPED', 'FULL_COMPLETED'] as const;

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function GameDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const user = getUser();

  const [game, setGame] = useState<GameDetail | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeScreenshot, setActiveScreenshot] = useState<string | null>(null);

  // Library state
  const [libraryEntryId, setLibraryEntryId] = useState<string | null>(null);
  const [addLoading, setAddLoading] = useState(false);
  const [removeLoading, setRemoveLoading] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Lists state
  const [myLists, setMyLists]           = useState<GameListSummary[]>([]);
  const [listsInGame, setListsInGame]   = useState<Set<string>>(new Set());
  const [listDropOpen, setListDropOpen] = useState(false);
  const [listLoading, setListLoading]   = useState<string | null>(null);
  const listDropRef = useRef<HTMLDivElement>(null);

  // Community stats + friends
  const [gameStats, setGameStats]     = useState<GameStats | null>(null);
  const [friends, setFriends]         = useState<FriendEntry[]>([]);

  // Review form
  // Tags communautaires
  const [tags, setTags]           = useState<GameTag[]>([]);
  const [tagInput, setTagInput]   = useState('');
  const [tagLoading, setTagLoading] = useState(false);

  const [myRating, setMyRating] = useState(0);
  const [myBody, setMyBody] = useState('');
  const [hasSpoiler, setHasSpoiler] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewMsg, setReviewMsg] = useState('');

  // Close dropdowns when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (listDropRef.current && !listDropRef.current.contains(e.target as Node)) {
        setListDropOpen(false);
      }
    }
    if (dropdownOpen || listDropOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [dropdownOpen, listDropOpen]);

  useEffect(() => {
    const load = async () => {
      try {
        const [gameData, reviewsData] = await Promise.all([
          gamesApi.getById(Number(id)),
          gamesApi.getReviews(Number(id)),
        ]);
        setGame(gameData);

        // Enrichit les reviews avec les statuts de like si connecté
        let enrichedReviews = reviewsData;
        if (user && reviewsData.length > 0) {
          try {
            const likeStatus = await likesApi.reviewsStatus(reviewsData.map((r: Review) => r.id));
            enrichedReviews = reviewsData.map((r: Review) => ({
              ...r,
              likeCount: likeStatus[r.id]?.count ?? 0,
              likedByMe: likeStatus[r.id]?.liked ?? false,
            }));
          } catch { /* non critique */ }
        }
        setReviews(enrichedReviews);
        const myReview = reviewsData.find((r: Review) => r.user.id === user?.id);
        if (myReview) {
          setMyRating(myReview.rating);
          setMyBody(myReview.body || '');
          setHasSpoiler(myReview.hasSpoiler);
        }

        // Tags communautaires (non-bloquant)
        socialApi.getGameTags(Number(id)).then(setTags).catch(() => {});

        // Stats communauté + amis (non-bloquants)
        gamesApi.getGameStats(Number(id)).then(setGameStats).catch(() => {});
        if (user) {
          gamesApi.getFriendsWhoPlayed(Number(id)).then(setFriends).catch(() => {});
        }

        // Load library membership + lists if logged in
        if (user) {
          try {
            const gameIds = await libraryApi.getMyGameIds();
            const gameIdStr = String(gameData.id);
            if (gameIds[gameIdStr]) {
              setLibraryEntryId(gameIds[gameIdStr].id);
            }
          } catch {
            // Not critical — ignore library load errors silently
          }
          try {
            const [allLists, inGame] = await Promise.all([
              listsApi.getMyLists(),
              listsApi.getListsForGame(gameData.id),
            ]);
            setMyLists(allLists);
            setListsInGame(new Set(inGame.map((l: any) => l.id)));
          } catch { /* ignore */ }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const addWithStatus = async (status: string) => {
    if (!user) { router.push('/login'); return; }
    if (!game) return;
    setAddLoading(true);
    setDropdownOpen(false);
    try {
      const result = await gamesApi.addToCollection(
        { id: game.id, name: game.title, coverUrl: game.coverUrl, platforms: game.platform },
        status,
      );
      // result should include the new entry id
      setLibraryEntryId(result?.id ?? result?.entryId ?? 'added');
    } catch (err: any) {
      if (err.message === 'Déjà dans ta collection') {
        // Already there — just mark it
        setLibraryEntryId('added');
      } else {
        console.error(err);
      }
    } finally {
      setAddLoading(false);
    }
  };

  const removeFromLibrary = async () => {
    if (!libraryEntryId || libraryEntryId === 'added') return;
    if (!confirm('Retirer ce jeu de ta bibliothèque ?')) return;
    setRemoveLoading(true);
    try {
      await libraryApi.removeEntry(libraryEntryId);
      setLibraryEntryId(null);
    } catch (err) {
      console.error(err);
    } finally {
      setRemoveLoading(false);
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) { router.push('/login'); return; }
    if (myRating === 0) { setReviewMsg('⚠️ Choisis une note'); return; }
    setReviewLoading(true);
    try {
      await gamesApi.upsertReview(Number(id), myRating, myBody, hasSpoiler);
      const updated = await gamesApi.getReviews(Number(id));
      setReviews(updated);
      setReviewMsg('✅ Review publiée !');
    } catch (err: any) {
      setReviewMsg(`❌ ${err.message}`);
    } finally {
      setReviewLoading(false);
    }
  };

  if (loading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-gray-400">Chargement...</p>
      </div>
    </div>
  );

  if (!game) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <p className="text-red-400">Jeu introuvable.</p>
    </div>
  );

  const avgReviewRating = reviews.length > 0
    ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1)
    : null;

  const hasPc = game.platforms.some((p) =>
    ['pc (microsoft windows)', 'windows', 'mac', 'linux'].some((k) => p.name.toLowerCase().includes(k))
  );

  // Encode nom du jeu pour les URLs de recherche
  const encodedTitle = encodeURIComponent(game.title);

  // Liens générés (indépendants de IGDB)
  const generatedLinks = [
    { label: 'GameFAQs',     icon: '🗂️', url: `https://gamefaqs.gamespot.com/search?q=${encodedTitle}`,                          color: 'text-yellow-400' },
    { label: 'HowLongToBeat',icon: '⏱️', url: `https://howlongtobeat.com/?q=${encodedTitle}`,                                     color: 'text-green-400' },
    { label: 'Speedrun.com', icon: '🏃', url: `https://www.speedrun.com/search?q=${encodedTitle}`,                                color: 'text-orange-400' },
    ...(hasPc ? [
      { label: 'PCGamingWiki', icon: '🖥️', url: `https://www.pcgamingwiki.com/w/index.php?search=${encodedTitle}`,               color: 'text-blue-300' },
      { label: 'SteamDB',      icon: '📊', url: game.steamAppId ? `https://steamdb.info/app/${game.steamAppId}/` : `https://steamdb.info/search/?q=${encodedTitle}`, color: 'text-cyan-400' },
      { label: 'IsThereAnyDeal', icon: '💰', url: `https://isthereanydeal.com/search/#q=${encodedTitle}`,                        color: 'text-lime-400' },
    ] : []),
  ];

  const inLibrary = libraryEntryId !== null;
  const canRemove = inLibrary && libraryEntryId !== 'added';

  return (
    <div className="min-h-screen bg-slate-900 text-white">

      {/* ── HERO ─────────────────────────────────────────────────────────────── */}
      <div className="relative border-b border-slate-800/80">
        {game.screenshots[0] && (
          <div className="absolute inset-0 overflow-hidden">
            <Image src={game.screenshots[0]} alt="" fill className="object-cover opacity-15" priority unoptimized />
            <div className="absolute inset-0 bg-gradient-to-b from-slate-900/30 via-slate-900/70 to-slate-900" />
          </div>
        )}

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-10 sm:pb-14 flex flex-col sm:flex-row gap-5 sm:gap-8 sm:items-end">
          {/* Cover */}
          <div className="flex-shrink-0 flex sm:block gap-4 items-end">
            {game.coverUrl ? (
              <Image
                src={game.coverUrl} alt={game.title}
                width={120} height={160}
                className="object-cover rounded-2xl shadow-2xl border border-slate-700/50 sm:w-40 sm:h-[213px]"
                unoptimized
              />
            ) : (
              <div className="w-[120px] sm:w-40 h-[160px] sm:h-[213px] bg-slate-800 rounded-2xl flex items-center justify-center text-5xl border border-slate-700">👾</div>
            )}
            {/* On mobile, show title next to cover */}
            <div className="sm:hidden flex-1 min-w-0">
              <div className="flex flex-wrap gap-1 mb-2">
                {game.genres.slice(0, 3).map((g) => (
                  <span key={g} className="text-[10px] bg-slate-700/80 text-gray-300 px-2 py-0.5 rounded-full border border-slate-600/50">{g}</span>
                ))}
              </div>
              <h1 className="text-xl font-extrabold leading-tight tracking-tight">{game.title}</h1>
              {(game.releaseDate || game.releaseYear) && (
                <p className="text-xs mt-1"><ReleaseBadge date={game.releaseDate} year={game.releaseYear} /></p>
              )}
            </div>
          </div>

          {/* Infos hero — hidden on mobile (shown next to cover above) */}
          <div className="flex-1 min-w-0 pb-1">
            {/* Genre tags (desktop only) */}
            <div className="hidden sm:flex flex-wrap gap-1.5 mb-3">
              {game.genres.map((g) => (
                <span key={g} className="text-xs bg-slate-700/80 text-gray-300 px-2.5 py-1 rounded-full border border-slate-600/50">{g}</span>
              ))}
            </div>

            <h1 className="hidden sm:block text-3xl sm:text-4xl font-extrabold leading-tight mb-3 tracking-tight">{game.title}</h1>

            {/* Metadata row (desktop: full; mobile: just developer/publisher since year shown above) */}
            <div className="flex flex-wrap gap-2 sm:gap-3 text-xs sm:text-sm text-gray-400 mb-3 sm:mb-4">
              {(game.releaseDate || game.releaseYear) && (
                <span className="hidden sm:flex"><ReleaseBadge date={game.releaseDate} year={game.releaseYear} /></span>
              )}
              {game.developer && (
                <Link href={`/?studio=${encodeURIComponent(game.developer)}`} className="flex items-center gap-1 hover:text-blue-300 transition-colors" title={`Autres jeux de ${game.developer}`}>
                  🏭 {game.developer}
                </Link>
              )}
              {game.publisher && game.publisher !== game.developer && (
                <Link href={`/?studio=${encodeURIComponent(game.publisher)}`} className="flex items-center gap-1 hover:text-blue-300 transition-colors" title={`Autres jeux de ${game.publisher}`}>
                  📦 {game.publisher}
                </Link>
              )}
            </div>

            {/* Platform badges */}
            <div className="flex flex-wrap gap-1.5 mb-5">
              {game.platforms.slice(0, 12).map((p) => (
                <PlatformBadge key={p.id} name={p.name} />
              ))}
              {game.platforms.length > 12 && (
                <span className="text-xs bg-slate-700 text-gray-400 px-2 py-0.5 rounded-md">
                  +{game.platforms.length - 12}
                </span>
              )}
            </div>

            {/* Scores + CTA */}
            <div className="flex flex-wrap items-center gap-3 relative">
              {game.totalRating && (
                <div className="bg-slate-800/80 border border-slate-700 rounded-xl px-4 py-2 text-center min-w-[70px]">
                  <p className="text-2xl font-black text-blue-400">{game.totalRating}</p>
                  <p className="text-[10px] text-gray-500 mt-0.5">IGDB · {game.totalRatingCount}</p>
                </div>
              )}
              {avgReviewRating && (
                <div className="bg-slate-800/80 border border-slate-700 rounded-xl px-4 py-2 text-center min-w-[70px]">
                  <p className="text-2xl font-black text-yellow-400">{avgReviewRating}</p>
                  <p className="text-[10px] text-gray-500 mt-0.5">Membres · {reviews.length}</p>
                </div>
              )}
              {game.openCritic?.score != null && (
                <a
                  href={game.openCritic.url ?? '#'}
                  target="_blank" rel="noopener noreferrer"
                  className="bg-slate-800/80 border border-slate-700 hover:border-green-600/50 rounded-xl px-4 py-2 text-center min-w-[70px] transition-colors group"
                  title="OpenCritic"
                >
                  <p className={`text-2xl font-black ${game.openCritic.score >= 75 ? 'text-green-400' : game.openCritic.score >= 50 ? 'text-yellow-400' : 'text-red-400'}`}>
                    {game.openCritic.score}
                  </p>
                  <p className="text-[10px] text-gray-500 mt-0.5 group-hover:text-green-500 transition-colors">
                    OC · {game.openCritic.numReviews} critiques
                  </p>
                </a>
              )}

              {/* ── Smart CTA ──────────────────────────────────────────────── */}
              {!inLibrary ? (
                /* Dropdown "Ajouter à ma liste" */
                <div className="relative" ref={dropdownRef}>
                  <button
                    onClick={() => {
                      if (!user) { router.push('/login'); return; }
                      setDropdownOpen((v) => !v);
                    }}
                    disabled={addLoading}
                    className="bg-blue-600 hover:bg-blue-500 active:scale-95 disabled:opacity-50 text-white font-bold px-6 py-3 rounded-xl transition-all shadow-lg shadow-blue-900/30 flex items-center gap-2"
                  >
                    {addLoading ? (
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <span>＋</span>
                    )}
                    Ajouter à ma liste
                    {!addLoading && (
                      <span className={`transition-transform duration-150 ${dropdownOpen ? 'rotate-180' : ''}`}>▾</span>
                    )}
                  </button>

                  {dropdownOpen && (
                    <div className="absolute top-full left-0 mt-2 z-50 bg-slate-800 border border-slate-700 rounded-2xl p-3 shadow-2xl w-72">
                      <p className="text-xs text-gray-400 mb-2 px-1">Choisir un statut</p>
                      <div className="grid grid-cols-2 gap-2">
                        {STATUS_KEYS.map((status) => (
                          <button
                            key={status}
                            onClick={() => addWithStatus(status)}
                            className={`${STATUS_COLORS[status]} hover:brightness-110 active:scale-95 text-white text-sm font-semibold px-3 py-2 rounded-xl transition-all text-left`}
                          >
                            {STATUS_LABELS[status]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* In-library state */
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-green-600/20 border border-green-600/40 text-green-400 font-bold px-4 py-2.5 rounded-xl text-sm flex items-center gap-1.5">
                    ✓ Dans ma liste
                  </span>
                  <Link
                    href="/library"
                    className="bg-slate-700 hover:bg-slate-600 text-white text-sm font-semibold px-4 py-2.5 rounded-xl transition-colors flex items-center gap-1.5"
                  >
                    ✎ Gérer dans ma bibliothèque →
                  </Link>
                  {canRemove && (
                    <button
                      onClick={removeFromLibrary}
                      disabled={removeLoading}
                      className="bg-red-700/80 hover:bg-red-600 disabled:opacity-50 text-white text-sm font-semibold px-3 py-2.5 rounded-xl transition-colors"
                    >
                      {removeLoading ? '...' : 'Retirer'}
                    </button>
                  )}
                </div>
              )}
            {/* ── Bouton "Mes listes" ─────────────────────────────────────── */}
              {user && (
                <div className="relative" ref={listDropRef}>
                  <button
                    onClick={() => setListDropOpen((v) => !v)}
                    className="flex items-center gap-2 bg-slate-700 hover:bg-slate-600 text-gray-300 font-semibold px-4 py-3 rounded-xl transition-all text-sm border border-slate-600"
                  >
                    📋 Mes listes
                    <span className={`transition-transform duration-150 text-xs ${listDropOpen ? 'rotate-180' : ''}`}>▾</span>
                  </button>

                  {listDropOpen && (
                    <div className="absolute top-full left-0 mt-2 z-50 bg-slate-800 border border-slate-700 rounded-2xl p-3 shadow-2xl w-64">
                      <p className="text-xs text-gray-400 mb-2 px-1">Ajouter à une liste</p>
                      {myLists.length === 0 ? (
                        <div className="text-center py-3">
                          <p className="text-xs text-gray-500 mb-2">Aucune liste créée</p>
                          <Link href="/lists" className="text-xs text-violet-400 hover:underline">
                            Créer ma première liste →
                          </Link>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
                          {myLists.map((lst) => {
                            const inList = listsInGame.has(lst.id);
                            return (
                              <button
                                key={lst.id}
                                disabled={listLoading === lst.id}
                                onClick={async () => {
                                  setListLoading(lst.id);
                                  try {
                                    if (inList) {
                                      await listsApi.removeItem(lst.id, game!.id);
                                      setListsInGame((prev) => { const s = new Set(prev); s.delete(lst.id); return s; });
                                    } else {
                                      await listsApi.addItem(lst.id, game!.id);
                                      setListsInGame((prev) => new Set([...prev, lst.id]));
                                    }
                                  } catch { /* already in list / ignore */ }
                                  finally { setListLoading(null); }
                                }}
                                className={`w-full text-left px-3 py-2 rounded-xl text-sm transition-all flex items-center gap-2 ${
                                  inList
                                    ? 'bg-violet-600/20 text-violet-300 border border-violet-600/30'
                                    : 'text-gray-300 hover:bg-slate-700'
                                }`}
                              >
                                <span>{inList ? '✓' : '+'}</span>
                                <span className="flex-1 truncate">{lst.title}</span>
                                <span className="text-gray-500 text-xs">{lst._count.items}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="border-t border-slate-700 mt-2 pt-2">
                        <Link href="/lists" className="block text-center text-xs text-gray-500 hover:text-gray-300 transition-colors py-1">
                          Gérer mes listes →
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── CONTENU ───────────────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-12 pb-10 sm:pb-14 grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">

        {/* ── Colonne principale (2/3) ─────────────────────────────────────── */}
        <div className="lg:col-span-2 flex flex-col gap-8">

          {/* Synopsis */}
          {game.summary && (
            <section>
              <h2 className="text-xl font-bold mb-3">Synopsis</h2>
              <p className="text-gray-300 leading-relaxed">{game.summary}</p>
            </section>
          )}

          {/* Vidéo trailer (1ère vidéo YouTube IGDB) */}
          {game.videos.length > 0 && (
            <section>
              <h2 className="text-xl font-bold mb-3">🎬 Trailer</h2>
              <div className="rounded-2xl overflow-hidden border border-slate-700/50 shadow-xl">
                <iframe
                  src={`https://www.youtube-nocookie.com/embed/${game.videos[0]}?rel=0&modestbranding=1`}
                  className="w-full aspect-video"
                  allowFullScreen
                  title={`${game.title} - Trailer`}
                />
              </div>
              {/* Autres vidéos */}
              {game.videos.length > 1 && (
                <div className="grid grid-cols-3 gap-2 mt-2">
                  {game.videos.slice(1, 4).map((vid, i) => (
                    <a
                      key={i}
                      href={`https://www.youtube.com/watch?v=${vid}`}
                      target="_blank" rel="noopener noreferrer"
                      className="relative aspect-video rounded-xl overflow-hidden border border-slate-700/50 group"
                    >
                      <Image
                        src={`https://img.youtube.com/vi/${vid}/mqdefault.jpg`}
                        alt={`Vidéo ${i + 2}`}
                        fill className="object-cover group-hover:scale-105 transition-transform duration-300"
                        unoptimized
                      />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                        <span className="text-2xl">▶</span>
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Screenshots */}
          {game.screenshots.length > 0 && (
            <section>
              <h2 className="text-xl font-bold mb-3">📸 Screenshots</h2>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {game.screenshots.slice(0, 6).map((url, i) => (
                  <button
                    key={i}
                    onClick={() => setActiveScreenshot(url)}
                    className="relative aspect-video rounded-xl overflow-hidden border border-slate-700/50 hover:border-blue-500/50 transition-colors group"
                  >
                    <Image src={url} alt={`Screenshot ${i + 1}`} fill className="object-cover group-hover:scale-105 transition-transform duration-300" unoptimized />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Reviews */}
          <section>
            <h2 className="text-xl font-bold mb-4">💬 Reviews ({reviews.length})</h2>

            {user ? (
              <form onSubmit={submitReview} className="bg-slate-800 border border-slate-700 rounded-2xl p-5 mb-6 flex flex-col gap-4">
                <p className="font-semibold text-sm text-gray-300">Ma review</p>
                <div className="flex gap-1.5">
                  {[1,2,3,4,5,6,7,8,9,10].map((n) => (
                    <button
                      key={n} type="button"
                      onClick={() => setMyRating(n)}
                      className={`w-8 h-8 rounded-lg text-sm font-bold transition-all ${n <= myRating ? 'bg-yellow-500 text-slate-900 scale-110' : 'bg-slate-700 text-gray-400 hover:bg-slate-600'}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <textarea
                  value={myBody}
                  onChange={(e) => setMyBody(e.target.value)}
                  rows={3}
                  placeholder="Ton avis sur le jeu... (optionnel)"
                  className="bg-slate-700 border border-slate-600 rounded-xl px-4 py-3 text-white text-sm resize-none focus:outline-none focus:border-blue-500 transition-colors"
                />
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-sm text-gray-400 cursor-pointer hover:text-gray-300 transition-colors">
                    <input type="checkbox" checked={hasSpoiler} onChange={(e) => setHasSpoiler(e.target.checked)} className="rounded" />
                    Contient des spoilers
                  </label>
                  <button type="submit" disabled={reviewLoading}
                    className="ml-auto bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-bold px-5 py-2 rounded-xl transition-colors"
                  >
                    {reviewLoading ? '...' : 'Publier'}
                  </button>
                  {reviewMsg && <span className="text-sm">{reviewMsg}</span>}
                </div>
              </form>
            ) : (
              <div className="bg-slate-800 border border-slate-700 rounded-2xl p-4 mb-6 text-center">
                <Link href="/login" className="text-blue-400 hover:underline">Connecte-toi</Link>
                {' '}pour laisser une review.
              </div>
            )}

            <div className="flex flex-col gap-3">
              {reviews.map((review) => (
                <div key={review.id} className="bg-slate-800 border border-slate-700/60 rounded-2xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <Link href={`/u/${review.user.username}`} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
                      {review.user.avatarUrl ? (
                        <img src={review.user.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                      ) : (
                        <span className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-xs font-bold text-white flex-shrink-0">
                          {review.user.username[0].toUpperCase()}
                        </span>
                      )}
                      <span className="font-bold text-sm">@{review.user.username}</span>
                    </Link>
                    <span className={`text-sm font-black px-3 py-1 rounded-full ${review.rating >= 8 ? 'bg-green-500/20 text-green-400' : review.rating >= 5 ? 'bg-yellow-500/20 text-yellow-400' : 'bg-red-500/20 text-red-400'}`}>
                      {review.rating}/10
                    </span>
                  </div>
                  {review.hasSpoiler && (
                    <span className="text-xs bg-red-900/40 text-red-400 border border-red-800/50 px-2 py-0.5 rounded mb-2 inline-block">
                      ⚠️ Spoiler
                    </span>
                  )}
                  {review.body && <p className="text-gray-300 text-sm leading-relaxed">{renderWithMentions(review.body)}</p>}
                  <div className="flex items-center justify-between mt-2">
                    <p className="text-xs text-gray-600">{new Date(review.createdAt).toLocaleDateString('fr-FR')}</p>
                    <div className="flex items-center gap-2">
                      {/* Signaler la review */}
                      {user && review.user.id !== user.id && (
                        <ReportReviewButton reviewId={review.id} />
                      )}
                      {user && review.user.id !== user.id ? (
                        <LikeButton
                          reviewId={review.id}
                          count={review.likeCount ?? 0}
                          liked={review.likedByMe ?? false}
                          onToggle={async () => {
                            const res = await likesApi.toggleReview(review.id);
                            setReviews((prev) => prev.map((r) =>
                              r.id === review.id ? { ...r, likeCount: res.count, likedByMe: res.liked } : r,
                            ));
                          }}
                        />
                      ) : (review.likeCount ?? 0) > 0 ? (
                        <LikeButton
                          reviewId={review.id}
                          count={review.likeCount ?? 0}
                          liked={false}
                          onToggle={async () => {}}
                          readOnly
                        />
                      ) : null}
                    </div>
                  </div>
                  {/* Section commentaires */}
                  <CommentSection
                    reviewId={review.id}
                    initialCount={review.commentCount}
                    currentUserId={user?.id}
                  />
                </div>
              ))}
              {reviews.length === 0 && (
                <p className="text-gray-500 text-center py-6">Aucune review pour l&apos;instant. Sois le premier !</p>
              )}
            </div>
          </section>
        </div>

        {/* ── Sidebar (1/3) ────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-5">

          {/* ⏱️ Durée de vie */}
          {(game.timeToBeatMain || game.timeToBeatSides || game.timeToBeatCompletionist) && (
            <Section title="⏱️ Durée de vie">
              <div className="flex flex-col gap-3">
                {game.timeToBeatSides && (
                  <div className="flex items-center justify-between">
                    <span className="text-gray-400 text-sm">⚡ Rush</span>
                    <span className="font-mono font-bold text-blue-300">{formatMinutes(game.timeToBeatSides)}</span>
                  </div>
                )}
                {game.timeToBeatMain && (
                  <div className="flex items-center justify-between border-t border-slate-700 pt-3">
                    <span className="text-gray-400 text-sm">📖 Histoire principale</span>
                    <span className="font-mono font-bold text-blue-400">{formatMinutes(game.timeToBeatMain)}</span>
                  </div>
                )}
                {game.timeToBeatCompletionist && (
                  <div className="flex items-center justify-between border-t border-slate-700 pt-3">
                    <span className="text-gray-400 text-sm">🏆 Complétion 100%</span>
                    <span className="font-mono font-bold text-yellow-400">{formatMinutes(game.timeToBeatCompletionist)}</span>
                  </div>
                )}
                <a
                  href={`https://howlongtobeat.com/?q=${encodedTitle}`}
                  target="_blank" rel="noopener noreferrer"
                  className="text-xs text-gray-500 hover:text-gray-400 text-center pt-1 transition-colors"
                >
                  Données HowLongToBeat →
                </a>
              </div>
            </Section>
          )}

          {/* 💰 Prix & Deals (PC uniquement) */}
          {game.deals.length > 0 && (
            <Section title="💰 Meilleurs prix PC">
              <div className="flex flex-col gap-2">
                {game.deals.slice(0, 5).map((deal, i) => (
                  <a
                    key={i}
                    href={deal.dealUrl}
                    target="_blank" rel="noopener noreferrer"
                    className={`flex items-center justify-between rounded-xl px-3 py-2.5 border transition-all hover:brightness-125 ${storeColor(deal.storeName)}`}
                  >
                    <span className="text-sm font-semibold">{deal.storeName}</span>
                    <div className="text-right">
                      <p className="text-sm font-black text-green-400">
                        {deal.salePrice === '0.00' ? 'Gratuit' : `$${deal.salePrice}`}
                      </p>
                      {deal.savings > 5 && (
                        <p className="text-xs text-gray-400 line-through">${deal.normalPrice}</p>
                      )}
                    </div>
                  </a>
                ))}
                <p className="text-[10px] text-gray-600 text-right px-1">Prix en USD</p>
                <div className="flex gap-2 pt-1">
                  <a
                    href={`https://isthereanydeal.com/search/#q=${encodedTitle}`}
                    target="_blank" rel="noopener noreferrer"
                    className="flex-1 text-center text-xs text-lime-400 hover:text-lime-300 border border-lime-900/50 rounded-lg py-2 transition-colors hover:bg-lime-900/10"
                  >
                    📈 Historique des prix (ITAD)
                  </a>
                  {game.steamAppId && (
                    <a
                      href={`https://steamdb.info/app/${game.steamAppId}/`}
                      target="_blank" rel="noopener noreferrer"
                      className="flex-1 text-center text-xs text-cyan-400 hover:text-cyan-300 border border-cyan-900/50 rounded-lg py-2 transition-colors hover:bg-cyan-900/10"
                    >
                      📊 SteamDB
                    </a>
                  )}
                </div>
              </div>
            </Section>
          )}

          {/* 🔗 Ressources & Communauté */}
          <Section title="🔗 Ressources & Liens">
            <div className="flex flex-col gap-1">
              {/* Liens IGDB (officiels, Reddit, etc.) */}
              {game.websites
                .filter((w) => WEBSITE_META[w.category])
                .map((w, i) => {
                  const meta = WEBSITE_META[w.category];
                  return (
                    <a
                      key={i}
                      href={w.url}
                      target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2 text-sm py-1.5 px-2 rounded-lg hover:bg-slate-700/50 transition-colors group"
                    >
                      <span>{meta.icon}</span>
                      <span className={`${meta.color} group-hover:underline`}>{meta.label}</span>
                      <span className="ml-auto text-gray-600 text-xs">↗</span>
                    </a>
                  );
                })}

              {/* Séparateur si on a des liens IGDB */}
              {game.websites.some((w) => WEBSITE_META[w.category]) && (
                <div className="h-px bg-slate-700/60 my-1" />
              )}

              {/* Liens générés */}
              {generatedLinks.map((link, i) => (
                <a
                  key={i}
                  href={link.url}
                  target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-2 text-sm py-1.5 px-2 rounded-lg hover:bg-slate-700/50 transition-colors group"
                >
                  <span>{link.icon}</span>
                  <span className={`${link.color} group-hover:underline`}>{link.label}</span>
                  <span className="ml-auto text-gray-600 text-xs">↗</span>
                </a>
              ))}
            </div>
          </Section>

          {/* 👥 Ami·es qui ont joué */}
          {friends.length > 0 && (
            <Section title="👥 Ami·es qui ont joué">
              <div className="flex flex-col gap-2">
                {friends.slice(0, 8).map(({ user: u, status, rating }) => (
                  <Link
                    key={u.id}
                    href={`/u/${u.username}`}
                    className="flex items-center gap-2.5 hover:bg-slate-700/40 rounded-xl p-1.5 -mx-1.5 transition-colors group"
                  >
                    {/* Avatar */}
                    {u.avatarUrl ? (
                      <img src={u.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                    ) : (
                      <div
                        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                        style={{ background: u.accentColor ?? 'linear-gradient(135deg,#6366f1,#a855f7)' }}
                      >
                        {u.username[0].toUpperCase()}
                      </div>
                    )}
                    {/* Nom */}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-gray-300 group-hover:text-white truncate leading-tight transition-colors">
                        {u.displayName ?? u.username}
                      </p>
                      <p className="text-[10px] text-gray-600 truncate leading-tight">
                        {STATUS_LABELS[status] ?? status}
                      </p>
                    </div>
                    {/* Note */}
                    {rating != null && (
                      <span className={`text-xs font-black px-2 py-0.5 rounded-full flex-shrink-0 ${rating >= 8 ? 'text-green-400 bg-green-500/15' : rating >= 5 ? 'text-yellow-400 bg-yellow-500/15' : 'text-red-400 bg-red-500/15'}`}>
                        {rating}/10
                      </span>
                    )}
                  </Link>
                ))}
                {friends.length > 8 && (
                  <p className="text-xs text-gray-600 text-center pt-1">+{friends.length - 8} autres</p>
                )}
              </div>
            </Section>
          )}

          {/* 📊 Stats communauté */}
          {gameStats && gameStats.totalPlayers > 0 && (
            <Section title="📊 Stats communauté">
              <div className="flex flex-col gap-3 text-sm">
                {/* Joueurs */}
                <div className="flex items-center justify-between">
                  <span className="text-gray-400 text-xs">Joueurs Gametracker</span>
                  <span className="font-bold text-white">{gameStats.totalPlayers}</span>
                </div>

                {/* Note moyenne */}
                {gameStats.avgRating != null && (
                  <div className="flex items-center justify-between">
                    <span className="text-gray-400 text-xs">Note moyenne</span>
                    <span className={`font-black text-sm ${gameStats.avgRating >= 8 ? 'text-green-400' : gameStats.avgRating >= 5 ? 'text-yellow-400' : 'text-red-400'}`}>
                      ★ {gameStats.avgRating} <span className="text-gray-600 font-normal text-xs">/ {gameStats.reviewCount} avis</span>
                    </span>
                  </div>
                )}

                {/* Temps moyen */}
                {gameStats.avgPlayTime != null && gameStats.avgPlayTime > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-gray-400 text-xs">Temps moyen</span>
                    <span className="font-bold text-blue-300">{formatMinutes(gameStats.avgPlayTime)}</span>
                  </div>
                )}

                {/* Taux de complétion */}
                {gameStats.completionRate > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-gray-400 text-xs">Taux de complétion</span>
                      <span className="font-bold text-xs text-green-400">{gameStats.completionRate}%</span>
                    </div>
                    <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                      <div className="h-full bg-green-500 rounded-full transition-all" style={{ width: `${gameStats.completionRate}%` }} />
                    </div>
                  </div>
                )}

                {/* Répartition statuts */}
                {Object.keys(gameStats.byStatus).length > 1 && (
                  <div className="pt-1 border-t border-slate-700/60">
                    <p className="text-[10px] text-gray-600 uppercase tracking-wider mb-2">Répartition</p>
                    <div className="flex flex-col gap-1">
                      {(['PLAYING','COMPLETED','FULL_COMPLETED','BACKLOG','WISHLIST','DROPPED'] as const)
                        .filter((s) => gameStats.byStatus[s])
                        .map((s) => {
                          const n = gameStats.byStatus[s];
                          const pct = Math.round((n / gameStats.totalPlayers) * 100);
                          const barColor: Record<string, string> = {
                            PLAYING: 'bg-blue-500', COMPLETED: 'bg-green-500', FULL_COMPLETED: 'bg-yellow-500',
                            BACKLOG: 'bg-slate-500', WISHLIST: 'bg-purple-500', DROPPED: 'bg-red-500',
                          };
                          return (
                            <div key={s} className="flex items-center gap-2">
                              <span className="text-[10px] text-gray-500 w-20 truncate">{STATUS_LABELS[s]?.replace(/^\S+\s/, '') ?? s}</span>
                              <div className="flex-1 h-1 bg-slate-700 rounded-full overflow-hidden">
                                <div className={`h-full rounded-full ${barColor[s] ?? 'bg-slate-500'}`} style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-[10px] text-gray-500 w-6 text-right">{n}</span>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            </Section>
          )}

          {/* ℹ️ Infos */}
          <Section title="ℹ️ Informations">
            <div className="flex flex-col gap-3 text-sm">
              {game.developer && (
                <div>
                  <span className="text-gray-500 block text-xs uppercase tracking-wide mb-0.5">Développeur</span>
                  <Link href={`/?studio=${encodeURIComponent(game.developer)}`} className="font-medium hover:text-blue-300 transition-colors" title={`Voir tous les jeux de ${game.developer}`}>
                    {game.developer} ↗
                  </Link>
                </div>
              )}
              {game.publisher && (
                <div>
                  <span className="text-gray-500 block text-xs uppercase tracking-wide mb-0.5">Éditeur</span>
                  <Link href={`/?studio=${encodeURIComponent(game.publisher)}`} className="font-medium hover:text-blue-300 transition-colors" title={`Voir tous les jeux de ${game.publisher}`}>
                    {game.publisher} ↗
                  </Link>
                </div>
              )}
              {(game.releaseDate || game.releaseYear) && (() => {
                const isUpcoming = game.releaseDate ? new Date(game.releaseDate + 'T12:00:00Z') > new Date() : false;
                return (
                  <div>
                    <span className="text-gray-500 block text-xs uppercase tracking-wide mb-0.5">
                      {isUpcoming ? 'Sortie prévue' : 'Sortie'}
                    </span>
                    <span className={`font-medium ${isUpcoming ? 'text-amber-400' : ''}`}>
                      {game.releaseDate ? formatReleaseDate(game.releaseDate) : String(game.releaseYear)}
                    </span>
                  </div>
                );
              })()}
              {game.genres.length > 0 && (
                <div>
                  <span className="text-gray-500 block text-xs uppercase tracking-wide mb-0.5">Genres</span>
                  <span className="font-medium">{game.genres.join(', ')}</span>
                </div>
              )}
              <div>
                <span className="text-gray-500 block text-xs uppercase tracking-wide mb-1.5">Plateformes</span>
                <div className="flex flex-wrap gap-1">
                  {game.platforms.map((p) => (
                    <PlatformBadge key={p.id} name={p.name} />
                  ))}
                </div>
              </div>
            </div>
          </Section>

          {/* 🏷️ Tags communautaires */}
          <Section title="🏷️ Tags communautaires">
            <div className="flex flex-col gap-3">
              {/* Liste des tags existants */}
              {tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <button
                      key={t.tag}
                      onClick={async () => {
                        if (!user) return;
                        try {
                          if (t.byMe) {
                            await socialApi.removeTag(game.id, t.tag);
                          } else {
                            await socialApi.addTag(game.id, t.tag);
                          }
                          const updated = await socialApi.getGameTags(game.id);
                          setTags(updated);
                        } catch { /* ignore */ }
                      }}
                      className={`text-xs px-2.5 py-1 rounded-full border transition-all ${
                        t.byMe
                          ? 'bg-violet-600/25 border-violet-500/50 text-violet-300'
                          : 'bg-slate-700/50 border-slate-600 text-gray-400 hover:border-violet-500/40 hover:text-violet-300'
                      }`}
                    >
                      {t.tag}
                      <span className="ml-1 text-[10px] opacity-60">{t.count}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-600">Aucun tag. Sois le premier !</p>
              )}

              {/* Formulaire ajout tag (connecté seulement) */}
              {user ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const raw = tagInput.trim();
                    if (!raw) return;
                    setTagLoading(true);
                    try {
                      await socialApi.addTag(game.id, raw);
                      const updated = await socialApi.getGameTags(game.id);
                      setTags(updated);
                      setTagInput('');
                    } catch { /* max atteint ou tag invalide */ }
                    finally { setTagLoading(false); }
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    placeholder="Ajouter un tag…"
                    maxLength={40}
                    className="flex-1 bg-slate-700/60 border border-slate-600 rounded-xl px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-violet-500 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={tagLoading || !tagInput.trim()}
                    className="text-xs bg-violet-700 hover:bg-violet-600 disabled:opacity-40 text-white px-3 py-1.5 rounded-xl transition-colors"
                  >
                    {tagLoading ? '…' : '+'}
                  </button>
                </form>
              ) : (
                <Link href="/login" className="text-xs text-gray-500 hover:text-blue-400 transition-colors">
                  Connecte-toi pour ajouter un tag
                </Link>
              )}
              <p className="text-[10px] text-gray-600">Max 5 tags par jeu · Clique sur un tag pour le voter/dé-voter</p>
            </div>
          </Section>

          {/* 🎮 Jeux similaires */}
          {game.similarGames.length > 0 && (
            <Section title="🎮 Dans le même style">
              <div className="flex flex-col gap-1">
                {game.similarGames.map((sg) => (
                  <Link
                    key={sg.id} href={`/games/${sg.id}`}
                    className="flex items-center gap-3 hover:bg-slate-700/50 rounded-xl p-2 transition-colors group"
                  >
                    {sg.coverUrl ? (
                      <Image src={sg.coverUrl} alt={sg.name} width={36} height={50}
                        className="object-cover rounded-lg flex-shrink-0 border border-slate-700/50"
                        unoptimized
                      />
                    ) : (
                      <div className="w-9 h-[50px] bg-slate-700 rounded-lg flex items-center justify-center flex-shrink-0 text-lg">👾</div>
                    )}
                    <span className="text-sm font-medium leading-tight group-hover:text-blue-300 transition-colors line-clamp-2">
                      {sg.name}
                    </span>
                  </Link>
                ))}
              </div>
            </Section>
          )}
        </div>
      </div>

      {/* ── Lightbox screenshot ───────────────────────────────────────────────── */}
      {activeScreenshot && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setActiveScreenshot(null)}
        >
          <div className="relative max-w-5xl w-full" onClick={(e) => e.stopPropagation()}>
            <Image src={activeScreenshot} alt="Screenshot" width={1280} height={720}
              className="w-full rounded-2xl shadow-2xl" unoptimized
            />
            <button
              onClick={() => setActiveScreenshot(null)}
              className="absolute top-3 right-3 bg-black/60 hover:bg-black text-white w-9 h-9 rounded-full flex items-center justify-center text-lg transition-colors"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
