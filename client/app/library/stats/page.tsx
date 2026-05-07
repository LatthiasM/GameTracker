'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts';
import { libraryApi, getUser, formatMinutes, STATUS_COLORS } from '@/lib/api';

// ─── Constantes ───────────────────────────────────────────────────────────────

const STATUS_LABELS: Record<string, string> = {
  WISHLIST: 'Wishlist', BACKLOG: 'Backlog', PLAYING: 'En cours',
  COMPLETED: 'Terminé', DROPPED: 'Abandonné', FULL_COMPLETED: 'Platine',
};
const STATUS_COLORS_HEX: Record<string, string> = {
  WISHLIST: '#6366f1', BACKLOG: '#f59e0b', PLAYING: '#3b82f6',
  COMPLETED: '#22c55e', DROPPED: '#ef4444', FULL_COMPLETED: '#f59e0b',
};

const RATING_COLORS = (r: number) =>
  r >= 8 ? '#22c55e' : r >= 5 ? '#f59e0b' : '#ef4444';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function minutesToH(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h${m > 0 ? String(m).padStart(2, '0') : ''}` : `${m}m`;
}

function coverSrc(url: string | null) {
  if (!url) return null;
  return url.startsWith('http') ? url : `https:${url}`;
}

// ─── Heatmap (GitHub-style) ───────────────────────────────────────────────────

const WEEK_DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const MONTHS_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];

function Heatmap({ activity }: { activity: Record<string, number> }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Remonter au dimanche il y a ~52 semaines
  const start = new Date(today);
  start.setDate(start.getDate() - 364);
  while (start.getDay() !== 0) start.setDate(start.getDate() - 1);

  // Construire les semaines
  const weeks: { date: Date; count: number }[][] = [];
  let cur = new Date(start);
  while (cur <= today) {
    const week: { date: Date; count: number }[] = [];
    for (let d = 0; d < 7; d++) {
      const iso = cur.toISOString().split('T')[0];
      week.push({ date: new Date(cur), count: activity[iso] ?? 0 });
      cur.setDate(cur.getDate() + 1);
      if (cur > today && d < 6) break;
    }
    weeks.push(week);
  }

  const maxCount = Math.max(1, ...Object.values(activity));

  const cellColor = (count: number) => {
    if (count === 0) return 'bg-slate-800';
    const intensity = count / maxCount;
    if (intensity < 0.25) return 'bg-violet-900';
    if (intensity < 0.5)  return 'bg-violet-700';
    if (intensity < 0.75) return 'bg-violet-500';
    return 'bg-violet-400';
  };

  // Labels des mois — on place le label au début de chaque nouveau mois
  const monthLabels: { weekIdx: number; label: string }[] = [];
  weeks.forEach((week, idx) => {
    const first = week[0].date;
    if (idx === 0 || first.getDate() <= 7) {
      const label = MONTHS_FR[first.getMonth()];
      if (!monthLabels.length || monthLabels[monthLabels.length - 1].label !== label) {
        monthLabels.push({ weekIdx: idx, label });
      }
    }
  });

  return (
    <div className="overflow-x-auto">
      {/* Mois */}
      <div className="flex mb-1 ml-8" style={{ gap: 3 }}>
        {weeks.map((_, idx) => {
          const ml = monthLabels.find((m) => m.weekIdx === idx);
          return (
            <div key={idx} style={{ width: 12, flexShrink: 0 }}>
              {ml && <span className="text-[10px] text-gray-500 whitespace-nowrap">{ml.label}</span>}
            </div>
          );
        })}
      </div>

      <div className="flex gap-1">
        {/* Jours de la semaine */}
        <div className="flex flex-col mr-1" style={{ gap: 3, paddingTop: 1 }}>
          {WEEK_DAYS.map((d, i) => (
            <div key={d} className="text-[9px] text-gray-600 leading-none" style={{ height: 12, lineHeight: '12px' }}>
              {i % 2 === 1 ? d : ''}
            </div>
          ))}
        </div>

        {/* Cellules */}
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col" style={{ gap: 3 }}>
            {week.map((day, di) => (
              <div
                key={di}
                title={`${day.date.toLocaleDateString('fr-FR')} — ${day.count} jeu${day.count > 1 ? 'x' : ''} ajouté${day.count > 1 ? 's' : ''}`}
                className={`w-3 h-3 rounded-sm ${cellColor(day.count)} transition-colors cursor-default`}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Légende */}
      <div className="flex items-center gap-1.5 mt-3 ml-8 text-[10px] text-gray-500">
        <span>Moins</span>
        {['bg-slate-800', 'bg-violet-900', 'bg-violet-700', 'bg-violet-500', 'bg-violet-400'].map((c) => (
          <div key={c} className={`w-3 h-3 rounded-sm ${c}`} />
        ))}
        <span>Plus</span>
      </div>
    </div>
  );
}

// ─── Tooltip custom Recharts ──────────────────────────────────────────────────

function GenreTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm shadow-xl">
      <p className="font-bold text-white mb-1">{d.name}</p>
      <p className="text-gray-300">{d.count} jeu{d.count > 1 ? 'x' : ''}</p>
      <p className="text-gray-400">{minutesToH(d.playTime)} joués</p>
    </div>
  );
}

function RatingTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm shadow-xl">
      <p className="font-bold" style={{ color: RATING_COLORS(d.rating) }}>★ {d.rating}/10</p>
      <p className="text-gray-300">{d.count} jeu{d.count > 1 ? 'x' : ''}</p>
    </div>
  );
}

// ─── Page principale ──────────────────────────────────────────────────────────

type DetailedStats = Awaited<ReturnType<typeof libraryApi.getDetailedStats>>;

export default function LibraryStatsPage() {
  const router = useRouter();
  const user   = getUser();
  const [stats,   setStats]   = useState<DetailedStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) { router.push('/login?from=library/stats'); return; }
    libraryApi.getDetailedStats()
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line

  const pieData = useMemo(() => {
    if (!stats) return [];
    return Object.entries(stats.byStatus)
      .filter(([, v]) => v > 0)
      .map(([key, value]) => ({ name: STATUS_LABELS[key] ?? key, value, key }));
  }, [stats]);

  const totalActivity = useMemo(
    () => Object.values(stats?.activity ?? {}).reduce((s, v) => s + v, 0),
    [stats],
  );

  if (loading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (!stats || stats.total === 0) return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center gap-4">
      <p className="text-5xl">📊</p>
      <p className="text-gray-400">Ajoute des jeux à ta bibliothèque pour voir tes stats.</p>
      <Link href="/library" className="text-violet-400 hover:underline text-sm">← Retour à la bibliothèque</Link>
    </div>
  );

  const completionRate = stats.total > 0
    ? Math.round((stats.completedCount / stats.total) * 100)
    : 0;

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">

        {/* ── Header ── */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <Link href="/library" className="text-xs text-gray-500 hover:text-violet-400 transition-colors mb-2 inline-block">
              ← Ma bibliothèque
            </Link>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">📊 Mes statistiques</h1>
            <p className="text-gray-500 mt-1 text-sm">@{user?.username}</p>
          </div>
        </div>

        {/* ── KPIs ── */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
          {[
            { label: 'Jeux', value: stats.total, color: 'text-blue-400' },
            { label: 'Temps total', value: formatMinutes(stats.totalPlayTime), color: 'text-green-400' },
            { label: 'Terminés', value: `${stats.completedCount} (${completionRate}%)`, color: 'text-yellow-400' },
            { label: 'Note moy.', value: stats.avgRating ? `★ ${stats.avgRating}` : '—', color: 'text-pink-400' },
          ].map(({ label, value, color }) => (
            <div key={label} className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 text-center">
              <p className={`text-2xl sm:text-3xl font-black ${color}`}>{value}</p>
              <p className="text-xs text-gray-500 mt-1">{label}</p>
            </div>
          ))}
        </div>

        {/* ── Row 1 : Pie statuts + Genres ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">

          {/* Répartition statuts */}
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-gray-300 mb-4">Répartition par statut</h2>
            <div className="flex items-center gap-4">
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={2}
                    dataKey="value"
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.key} fill={STATUS_COLORS_HEX[entry.key] ?? '#6b7280'} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: number, name: string) => [
                      `${val} jeu${val > 1 ? 'x' : ''} (${Math.round((val / stats.total) * 100)}%)`,
                      name,
                    ]}
                    contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 12, fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            {/* Légende custom */}
            <div className="flex flex-wrap gap-x-4 gap-y-2 mt-2">
              {pieData.map((d) => (
                <div key={d.key} className="flex items-center gap-1.5 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: STATUS_COLORS_HEX[d.key] }} />
                  <span className="text-gray-400">{d.name}</span>
                  <span className="text-gray-300 font-semibold">{d.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Top genres */}
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-gray-300 mb-4">Top genres</h2>
            {stats.topGenres.length === 0 ? (
              <p className="text-gray-500 text-sm">Aucune donnée de genre.</p>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart
                  data={stats.topGenres.slice(0, 8)}
                  layout="vertical"
                  margin={{ top: 0, right: 16, left: 0, bottom: 0 }}
                >
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={100}
                    tick={{ fill: '#9ca3af', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<GenreTooltip />} cursor={{ fill: 'rgba(139,92,246,0.1)' }} />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} fill="#8b5cf6" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* ── Row 2 : Distribution notes + Top jeux ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">

          {/* Distribution des notes */}
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-gray-300 mb-4">Distribution des notes</h2>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={stats.ratingDist} margin={{ top: 0, right: 8, left: -20, bottom: 0 }}>
                <XAxis
                  dataKey="rating"
                  tick={{ fill: '#9ca3af', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#9ca3af', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<RatingTooltip />} cursor={{ fill: 'rgba(139,92,246,0.1)' }} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {stats.ratingDist.map((d) => (
                    <Cell key={d.rating} fill={RATING_COLORS(d.rating)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="text-[11px] text-gray-600 text-center mt-1">
              {stats.ratingDist.reduce((s, d) => s + d.count, 0)} jeux notés
              {stats.avgRating && ` · Moyenne ★ ${stats.avgRating}`}
            </p>
          </div>

          {/* Top 10 temps de jeu */}
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
            <h2 className="text-sm font-bold text-gray-300 mb-4">Top temps de jeu</h2>
            {stats.topByPlayTime.length === 0 ? (
              <p className="text-gray-500 text-sm">Aucun temps de jeu enregistré.</p>
            ) : (
              <div className="space-y-2.5">
                {stats.topByPlayTime.slice(0, 6).map((g, i) => {
                  const maxTime = stats.topByPlayTime[0].playTime;
                  const pct = Math.round((g.playTime / maxTime) * 100);
                  const src = coverSrc(g.coverUrl);
                  return (
                    <div key={i} className="flex items-center gap-3">
                      <span className="text-xs font-black text-gray-600 w-4 flex-shrink-0 text-right">
                        {i + 1}
                      </span>
                      {src
                        ? <Image src={src} alt={g.title} width={24} height={32}
                            className="rounded object-cover flex-shrink-0" unoptimized />
                        : <div className="w-6 h-8 bg-slate-700 rounded flex-shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{g.title}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <div className="flex-1 h-1.5 bg-slate-700 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-violet-500 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-gray-400 flex-shrink-0">{minutesToH(g.playTime)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── Heatmap activité ── */}
        <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-gray-300">Activité — 12 derniers mois</h2>
            <span className="text-xs text-gray-500">
              {totalActivity} jeu{totalActivity > 1 ? 'x' : ''} ajouté{totalActivity > 1 ? 's' : ''}
            </span>
          </div>
          <Heatmap activity={stats.activity} />
        </div>

      </div>
    </div>
  );
}
