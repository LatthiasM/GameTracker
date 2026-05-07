'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { socialApi, TrendingGame, TrendingReview } from '@/lib/api';

type Period = 'week' | 'month' | 'all';
type Tab    = 'games' | 'reviews';

const PERIOD_LABELS: Record<Period, string> = {
  week:  'Cette semaine',
  month: 'Ce mois-ci',
  all:   'Tout temps',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ScoreBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = Math.min(100, Math.round((value / (max || 1)) * 100));
  return (
    <div className="h-1 bg-slate-700 rounded-full overflow-hidden">
      <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function ratingColor(r: number) {
  if (r >= 8) return 'text-green-400 bg-green-500/15 border-green-500/30';
  if (r >= 6) return 'text-yellow-400 bg-yellow-500/15 border-yellow-500/30';
  return 'text-red-400 bg-red-500/15 border-red-500/30';
}

function renderWithMentions(text: string) {
  return text.split(/(@[a-zA-Z0-9_]+)/g).map((part, i) =>
    part.startsWith('@')
      ? <Link key={i} href={`/u/${part.slice(1)}`} className="text-violet-400 hover:underline font-medium">{part}</Link>
      : <span key={i}>{part}</span>
  );
}

// ─── Section jeux tendances ───────────────────────────────────────────────────

function TrendingGames({ period }: { period: Period }) {
  const [games, setGames]     = useState<TrendingGame[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    socialApi.getTrending(period)
      .then(setGames).catch(() => setGames([]))
      .finally(() => setLoading(false));
  }, [period]);

  const maxScore = games[0]?.score ?? 1;

  if (loading) return <Spinner />;
  if (!games.length) return <Empty label="Pas encore d'activité sur cette période." onAll={() => {}} />;

  return (
    <>
      <div className="flex gap-4 mb-5 text-[11px] text-gray-600">
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-yellow-500 inline-block" /> Note communauté</span>
        <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-violet-500 inline-block" /> Interactions</span>
      </div>
      <div className="flex flex-col gap-3">
        {games.map((entry, i) => (
          <Link key={entry.game.id} href={`/games/${entry.game.id}`}
            className="group bg-slate-800/60 border border-slate-700/60 hover:border-slate-500/60 rounded-2xl p-4 transition-all hover:bg-slate-800/90">
            <div className="flex gap-4 items-center">
              <div className="flex-shrink-0 w-8 text-center">
                {i < 3
                  ? <span className="text-xl">{['🥇', '🥈', '🥉'][i]}</span>
                  : <span className="text-lg font-black text-gray-600">#{i + 1}</span>}
              </div>
              <div className="flex-shrink-0">
                {entry.game.coverUrl
                  ? <Image src={entry.game.coverUrl} alt={entry.game.title} width={48} height={64}
                      className="rounded-xl object-cover border border-slate-700/50 group-hover:border-violet-500/40 transition-colors" unoptimized />
                  : <div className="w-12 h-16 bg-slate-700 rounded-xl flex items-center justify-center text-xl border border-slate-700">👾</div>}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h2 className="font-bold text-sm text-white group-hover:text-violet-300 transition-colors leading-tight line-clamp-1">{entry.game.title}</h2>
                  <span className={`flex-shrink-0 text-sm font-black px-2.5 py-0.5 rounded-full border ${ratingColor(entry.avgRating)}`}>★ {entry.avgRating}</span>
                </div>
                <div className="space-y-1.5 mb-2">
                  <ScoreBar value={entry.avgRating} max={10} color="bg-yellow-500" />
                  <ScoreBar value={entry.score} max={maxScore} color="bg-violet-500" />
                </div>
                <div className="flex items-center gap-3 text-[11px] text-gray-500">
                  <span>📝 {entry.reviewCount}</span>
                  <span>♥ {entry.recentLikes}</span>
                  <span>💬 {entry.recentComments}</span>
                  <span className="ml-auto text-gray-600">{entry.interactions} interaction{entry.interactions > 1 ? 's' : ''}</span>
                </div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}

// ─── Section reviews tendances ────────────────────────────────────────────────

function TrendingReviews({ period }: { period: Period }) {
  const [reviews, setReviews] = useState<TrendingReview[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    socialApi.getTrendingReviews(period)
      .then(setReviews).catch(() => setReviews([]))
      .finally(() => setLoading(false));
  }, [period]);

  if (loading) return <Spinner />;
  if (!reviews.length) return <Empty label="Aucune review avec du texte sur cette période." onAll={() => {}} />;

  return (
    <div className="flex flex-col gap-5">
      {reviews.map((review, idx) => (
        <div key={review.id} className="bg-slate-800 border border-slate-700/60 rounded-2xl p-5 hover:border-slate-600 transition-colors">
          <div className="flex items-start gap-4 mb-4">
            {/* Rang */}
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-sm font-black text-gray-400">
              {idx < 3 ? ['🥇','🥈','🥉'][idx] : idx + 1}
            </div>
            {/* Cover */}
            <Link href={`/games/${review.game.id}`} className="flex-shrink-0 group">
              {review.game.coverUrl
                ? <Image src={review.game.coverUrl.replace('t_thumb','t_cover_big')} alt={review.game.title}
                    width={48} height={64} className="object-cover rounded-lg border border-slate-700 group-hover:border-violet-500 transition-colors" unoptimized />
                : <div className="w-12 h-16 bg-slate-700 rounded-lg flex items-center justify-center text-xl">👾</div>}
            </Link>
            {/* Infos */}
            <div className="flex-1 min-w-0">
              <Link href={`/games/${review.game.id}`} className="font-bold text-base hover:text-violet-300 transition-colors line-clamp-1">
                {review.game.title}
              </Link>
              <div className="flex items-center gap-2 mt-1">
                <Link href={`/u/${review.user.username}`} className="flex items-center gap-1.5 hover:opacity-80">
                  {review.user.avatarUrl
                    ? <img src={review.user.avatarUrl} alt="" className="w-5 h-5 rounded-full object-cover" />
                    : <div className="w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold text-white"
                        style={{ background: review.user.accentColor ?? 'linear-gradient(135deg,#6366f1,#a855f7)' }}>
                        {review.user.username[0].toUpperCase()}
                      </div>}
                  <span className="text-xs text-gray-400">{review.user.displayName ?? review.user.username}</span>
                </Link>
                <span className="text-gray-600 text-xs">·</span>
                <span className="text-xs text-gray-500">
                  {new Date(review.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              </div>
            </div>
            {/* Note + likes */}
            <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
              <span className={`text-sm font-black px-3 py-1 rounded-full ${ratingColor(review.rating)}`}>{review.rating}/10</span>
              <span className="flex items-center gap-1 text-xs text-pink-400/80">♥ <span className="font-semibold">{review.likeCount}</span></span>
            </div>
          </div>
          {/* Corps */}
          {review.hasSpoiler ? (
            <details>
              <summary className="text-xs text-red-400 bg-red-900/20 border border-red-800/40 rounded-lg px-3 py-1.5 cursor-pointer inline-flex items-center gap-1.5 select-none">
                ⚠️ Spoiler — cliquer pour révéler
              </summary>
              <p className="text-gray-300 text-sm leading-relaxed mt-3">{renderWithMentions(review.body!)}</p>
            </details>
          ) : (
            <p className="text-gray-300 text-sm leading-relaxed">{renderWithMentions(review.body!)}</p>
          )}
          <div className="mt-4 pt-3 border-t border-slate-700/40">
            <Link href={`/games/${review.game.id}`} className="text-xs text-gray-500 hover:text-violet-400 transition-colors">
              Voir la fiche de {review.game.title} →
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Helpers UI ───────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="flex justify-center py-20">
      <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function Empty({ label, onAll }: { label: string; onAll: () => void }) {
  return (
    <div className="text-center py-20">
      <p className="text-4xl mb-3">🎮</p>
      <p className="text-gray-400">{label}</p>
      <button onClick={onAll} className="mt-3 text-sm text-violet-400 hover:underline">Voir tout temps →</button>
    </div>
  );
}

// ─── Page principale ──────────────────────────────────────────────────────────

export default function TrendingPage() {
  const [tab, setTab]       = useState<Tab>('games');
  const [period, setPeriod] = useState<Period>('week');

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">

        {/* Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-extrabold tracking-tight">🔥 Tendances</h1>
          <p className="text-gray-400 mt-1 text-sm">Ce que la communauté aime en ce moment</p>
        </div>

        {/* Onglets Jeux / Reviews */}
        <div className="flex gap-1 bg-slate-800 p-1 rounded-xl mb-6 border border-slate-700">
          {([['games', '🎮 Jeux'], ['reviews', '💬 Reviews']] as const).map(([key, label]) => (
            <button key={key} onClick={() => setTab(key)}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-all ${
                tab === key ? 'bg-violet-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}>
              {label}
            </button>
          ))}
        </div>

        {/* Filtres période */}
        <div className="flex gap-2 mb-8">
          {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                period === p
                  ? 'bg-slate-700 text-white border border-slate-500'
                  : 'bg-slate-800/60 text-gray-400 hover:bg-slate-700 hover:text-white border border-slate-700'
              }`}>
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>

        {/* Contenu */}
        {tab === 'games'
          ? <TrendingGames   period={period} />
          : <TrendingReviews period={period} />}

        {/* Footer */}
        <p className="text-center text-xs text-gray-700 mt-10">
          Calculé sur les {tab === 'games' ? 'reviews, likes et commentaires' : 'likes reçus'}{' '}
          {period === 'week' ? 'des 7 derniers jours' : period === 'month' ? 'des 30 derniers jours' : 'de toute la plateforme'}.
        </p>
      </div>
    </div>
  );
}
