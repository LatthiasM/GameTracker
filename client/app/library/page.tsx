'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { libraryApi, gamesApi, listsApi, getUser, formatMinutes, STATUS_COLORS, shortPlatforms, GameListSummary } from '@/lib/api';

// ─── Constantes ───────────────────────────────────────────────────────────────

const ALL_STATUSES = ['WISHLIST', 'BACKLOG', 'PLAYING', 'COMPLETED', 'DROPPED', 'FULL_COMPLETED'];

const STATUS_EMOJIS: Record<string, string> = {
  WISHLIST: '🔖', BACKLOG: '📦', PLAYING: '🎮',
  COMPLETED: '✅', DROPPED: '❌', FULL_COMPLETED: '🏆',
};

const STATUS_SHORT: Record<string, string> = {
  WISHLIST: 'Wishlist', BACKLOG: 'Backlog', PLAYING: 'En cours',
  COMPLETED: 'Terminé', DROPPED: 'Abandonné', FULL_COMPLETED: 'Platine',
};

/** Glow ring par statut pour les cartes bibliothèque */
const STATUS_GLOW: Record<string, string> = {
  WISHLIST:       'ring-1 ring-violet-500/40',
  BACKLOG:        'ring-1 ring-slate-500/30',
  PLAYING:        'ring-2 ring-blue-500/65 shadow-[0_0_16px_rgba(59,130,246,0.38)]',
  COMPLETED:      'ring-2 ring-green-600/55 shadow-[0_0_14px_rgba(34,197,94,0.32)]',
  DROPPED:        'ring-1 ring-red-900/50',
  FULL_COMPLETED: 'ring-2 ring-amber-500/65 shadow-[0_0_22px_rgba(245,158,11,0.48)]',
};

/** Couleur de fond pour la barre statut (sans emoji) */
const STATUS_BAR: Record<string, string> = {
  WISHLIST: 'bg-violet-700', BACKLOG: 'bg-slate-600', PLAYING: 'bg-blue-700',
  COMPLETED: 'bg-green-700', DROPPED: 'bg-red-800', FULL_COMPLETED: 'bg-amber-600',
};

// ─── Types ────────────────────────────────────────────────────────────────────

interface GameEntry {
  id: string;
  status: string;
  playTime: number;
  rating: number | null;
  notes: string | null;
  isFavorite: boolean;
  speedrunPB: number | null;
  ownedPlatform: string | null;
  addedAt: string;
  game: {
    id: number;
    title: string;
    coverUrl: string | null;
    platform: string | null;
    genres: string | null;
    developer: string | null;
    publisher: string | null;
    timeToBeatMain: number | null;
    timeToBeatSides: number | null;
    timeToBeatCompletionist: number | null;
    gameModes: string | null;
  };
}

interface LibraryData {
  entries: GameEntry[];
  stats: { totalPlayTime: number; byStatus: Record<string, number>; total: number };
}

// ─── Utilitaires temps ────────────────────────────────────────────────────────

function minutesToHoursStr(min: number): string {
  if (!min) return '';
  const h = min / 60;
  return Number(h.toFixed(1)).toString();
}

function hoursStrToMinutes(h: string): number {
  const n = parseFloat(h);
  return isNaN(n) || n < 0 ? 0 : Math.round(n * 60);
}

function secondsToTimecode(s: number | null): string {
  if (!s) return '';
  const h   = Math.floor(s / 3600);
  const m   = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function timecodeToSeconds(tc: string): number | null {
  const clean = tc.trim();
  if (!clean) return null;
  const parts = clean.split(':').map(Number);
  if (parts.some(isNaN)) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

function formatSpeedrun(s: number | null): string {
  if (!s) return '—';
  const h   = Math.floor(s / 3600);
  const m   = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h${String(m).padStart(2, '0')}m${String(sec).padStart(2, '0')}s`;
  return `${m}m${String(sec).padStart(2, '0')}s`;
}

function coverSrc(url: string | null): string | null {
  if (!url) return null;
  return url.startsWith('http') ? url : `https:${url}`;
}

// ─── Quick Status Picker (mini-dropdown) ──────────────────────────────────────

function QuickStatusPicker({
  current,
  onSelect,
  onClose,
}: {
  current: string;
  onSelect: (s: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    // Small delay to avoid closing immediately on the click that opened it
    const t = setTimeout(() => document.addEventListener('mousedown', handler), 50);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', handler); };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="absolute right-0 top-full mt-1.5 z-50 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl shadow-black/60 py-1.5 min-w-[170px] overflow-hidden"
      onClick={(e) => e.stopPropagation()}
    >
      <p className="text-[10px] text-gray-600 uppercase tracking-wider px-3 pb-1.5 pt-0.5">Changer le statut</p>
      {ALL_STATUSES.map((s) => (
        <button
          key={s}
          onClick={() => { onSelect(s); onClose(); }}
          className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center gap-2.5 ${
            s === current
              ? 'text-white font-semibold bg-slate-700/60'
              : 'text-gray-300 hover:bg-slate-700 hover:text-white'
          }`}
        >
          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${STATUS_COLORS[s]}`} />
          <span>{STATUS_EMOJIS[s]}</span>
          <span className="flex-1">{STATUS_SHORT[s]}</span>
          {s === current && <span className="text-[10px] text-blue-400 font-normal">actuel</span>}
        </button>
      ))}
    </div>
  );
}

// ─── Panel d'édition latéral ──────────────────────────────────────────────────

function EditPanel({
  entry, onClose, onSave, onRemove,
}: {
  entry: GameEntry | null;
  onClose: () => void;
  onSave: (entryId: string, data: object) => Promise<void>;
  onRemove: (entryId: string, title: string) => Promise<void>;
}) {
  const [status,        setStatus]        = useState('');
  const [hoursInput,    setHoursInput]    = useState('');
  const [rating,        setRating]        = useState<number | ''>('');
  const [notes,         setNotes]         = useState('');
  const [speedrun,      setSpeedrun]      = useState('');
  const [isFav,         setIsFav]         = useState(false);
  const [ownedPlatform, setOwnedPlatform] = useState('');
  const [saving,          setSaving]          = useState(false);
  const [reviewPublishing, setReviewPublishing] = useState(false);
  const [reviewMsg,        setReviewMsg]        = useState('');
  const [statusChangedByUser, setStatusChangedByUser] = useState(false);
  /** Données HLTB fetchées en background si absentes en DB */
  const [localTtb, setLocalTtb] = useState<{
    main: number | null; sides: number | null; comp: number | null;
  } | null>(null);
  /** Listes custom de l'utilisateur */
  const [myLists,     setMyLists]     = useState<GameListSummary[]>([]);
  const [listsInGame, setListsInGame] = useState<Set<string>>(new Set());
  const [listLoading, setListLoading] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    setStatus(entry.status);
    setHoursInput(minutesToHoursStr(entry.playTime));
    setRating(entry.rating ?? '');
    setNotes(entry.notes ?? '');
    setSpeedrun(secondsToTimecode(entry.speedrunPB));
    setIsFav(entry.isFavorite);
    setOwnedPlatform(entry.ownedPlatform ?? '');
    setLocalTtb(null);
    setStatusChangedByUser(false);
    setListsInGame(new Set());
    setReviewMsg('');
    setReviewPublishing(false);

    // Fetch listes + appartenance du jeu en parallèle
    Promise.all([
      listsApi.getMyLists(),
      listsApi.getListsForGame(entry.game.id),
    ]).then(([all, inGame]) => {
      setMyLists(all);
      setListsInGame(new Set(inGame.map((l: any) => l.id)));
    }).catch(() => {});

    // Si le jeu n'a pas encore de données HLTB en DB, on les fetch en arrière-plan
    const { timeToBeatMain, timeToBeatSides, timeToBeatCompletionist } = entry.game;
    if (!timeToBeatMain && !timeToBeatSides && !timeToBeatCompletionist) {
      gamesApi.getById(entry.game.id).then((detail: any) => {
        if (detail.timeToBeatMain || detail.timeToBeatSides || detail.timeToBeatCompletionist) {
          setLocalTtb({
            main:  detail.timeToBeatMain  ?? null,
            sides: detail.timeToBeatSides ?? null,
            comp:  detail.timeToBeatCompletionist ?? null,
          });
        }
      }).catch(() => {});
    }
  }, [entry?.id]); // eslint-disable-line

  // Si le statut a déjà été changé AVANT l'arrivée des données HLTB, on tente le remplissage rétroactif
  useEffect(() => {
    if (!localTtb || !statusChangedByUser) return;
    if (hoursInput && parseFloat(hoursInput) !== 0) return;
    const isPureMultiLocal = entry?.game.gameModes
      ? entry.game.gameModes.split(',').map((m) => m.trim().toLowerCase()).some((m) =>
          m.includes('multiplayer') || m.includes('mmo') || m.includes('battle royale')
        ) && !entry.game.gameModes.toLowerCase().includes('single')
      : false;
    if (isPureMultiLocal) return;
    let p: number | null = null;
    if (status === 'COMPLETED')      p = localTtb.main  ?? localTtb.sides ?? null;
    if (status === 'FULL_COMPLETED') p = localTtb.comp  ?? localTtb.main  ?? null;
    if (status === 'PLAYING')        p = localTtb.sides ?? localTtb.main  ?? null;
    if (p !== null) setHoursInput(minutesToHoursStr(p));
  }, [localTtb]); // eslint-disable-line

  if (!entry) return null;

  const g   = entry.game;
  const src = coverSrc(g.coverUrl);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(entry.id, {
        status,
        playTime:      hoursStrToMinutes(hoursInput),
        rating:        rating === '' ? null : Number(rating),
        notes:         notes || null,
        isFavorite:    isFav,
        speedrunPB:    timecodeToSeconds(speedrun),
        ownedPlatform: ownedPlatform || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  // ─── Détection solo / multi ───────────────────────────────────────────────
  const modesList = g.gameModes
    ? g.gameModes.split(',').map((m) => m.trim().toLowerCase())
    : [];
  const hasSinglePlayer = modesList.length === 0 || modesList.some((m) => m.includes('single'));
  const hasMulti        = modesList.some((m) => m.includes('multiplayer') || m.includes('mmo') || m.includes('battle royale'));
  const hasCoop         = modesList.some((m) => m.includes('co-op') || m.includes('coop') || m.includes('co-operative') || m.includes('split'));
  /** Vrai si le jeu est purement multijoueur (aucun mode solo) */
  const isPureMulti = modesList.length > 0 && !hasSinglePlayer;

  // Valeurs HLTB : DB en priorité, sinon données fetchées en background
  const ttbMain  = g.timeToBeatMain          ?? localTtb?.main  ?? null;
  const ttbSides = g.timeToBeatSides         ?? localTtb?.sides ?? null;
  const ttbComp  = g.timeToBeatCompletionist ?? localTtb?.comp  ?? null;

  /** Durée HLTB suggérée pour un statut donné (indépendant du state) */
  const getPresetForStatus = (s: string): number | null => {
    if (isPureMulti) return null;
    if (s === 'COMPLETED')      return ttbMain  ?? ttbSides ?? null;
    if (s === 'FULL_COMPLETED') return ttbComp  ?? ttbMain  ?? null;
    if (s === 'PLAYING')        return ttbSides ?? ttbMain  ?? null;
    return null;
  };

  /** Change le statut ET pré-remplit les heures si le champ est encore vide */
  const handleStatusChange = (s: string) => {
    setStatus(s);
    setStatusChangedByUser(true);
    if (!hoursInput || parseFloat(hoursInput) === 0) {
      const p = getPresetForStatus(s);
      if (p !== null) setHoursInput(minutesToHoursStr(p));
    }
  };

  const preset  = getPresetForStatus(status);
  const hasHltb = !isPureMulti && (ttbMain || ttbSides || ttbComp);

  return (
    <>
      {/* Overlay fond */}
      <div className="fixed inset-0 bg-black/60 z-40 backdrop-blur-sm" onClick={onClose} />

      {/* Panel */}
      <div className="fixed inset-y-0 right-0 w-full max-w-[420px] bg-slate-900 border-l border-slate-700/60 z-50 flex flex-col shadow-2xl">

        {/* Header sticky */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-700/60 bg-slate-900/95 backdrop-blur flex-shrink-0">
          <button onClick={onClose} className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-slate-700 transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
              <path d="M19 12H5M12 5l-7 7 7 7"/>
            </svg>
          </button>
          {src && (
            <Image src={src} alt={g.title} width={36} height={50}
              className="object-cover rounded-lg border border-slate-700 flex-shrink-0" unoptimized />
          )}
          <div className="flex-1 min-w-0">
            <p className="font-bold text-sm truncate">{g.title}</p>
            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
              {hasSinglePlayer && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-900/60 text-blue-300 border border-blue-700/50">🎮 Solo</span>
              )}
              {hasMulti && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-900/60 text-violet-300 border border-violet-700/50">👥 Multi</span>
              )}
              {hasCoop && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-900/60 text-emerald-300 border border-emerald-700/50">🤝 Coop</span>
              )}
              {modesList.length > 0 && (
                <p className="text-[10px] text-gray-600 truncate ml-0.5">{g.platform || ''}</p>
              )}
              {modesList.length === 0 && (
                <p className="text-xs text-gray-500 truncate">{g.platform || 'Multi'}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => setIsFav((v) => !v)}
              className={`text-xl transition-transform ${isFav ? 'text-yellow-400 scale-110' : 'text-gray-600 hover:text-yellow-400'}`}
              title={isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            >★</button>
            <Link href={`/games/${g.id}`} className="text-xs text-blue-400 hover:underline">
              Voir →
            </Link>
          </div>
        </div>

        {/* Contenu scrollable */}
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-6">

          {/* ── Statut ── */}
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">Statut</p>
            <div className="grid grid-cols-2 gap-2">
              {ALL_STATUSES.map((s) => (
                <button key={s} onClick={() => handleStatusChange(s)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-semibold transition-all ${
                    status === s
                      ? `${STATUS_COLORS[s]} border-transparent text-white shadow-lg scale-[1.02]`
                      : 'border-slate-700 text-gray-400 hover:border-slate-500 hover:text-white bg-slate-800/40'
                  }`}
                >
                  <span>{STATUS_EMOJIS[s]}</span>
                  <span className="truncate">{STATUS_SHORT[s]}</span>
                </button>
              ))}
            </div>
          </div>

          {/* ── Temps de jeu ── */}
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">⏱️ Temps de jeu</p>
            <div className="flex items-center gap-3 mb-3">
              <div className="relative flex-1">
                <input
                  type="number" min={0} step={0.5}
                  value={hoursInput}
                  onChange={(e) => setHoursInput(e.target.value)}
                  placeholder="0"
                  className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-white pr-10 focus:outline-none focus:border-blue-500 transition-colors"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500 text-sm pointer-events-none">h</span>
              </div>
              {hoursInput && (
                <span className="text-sm text-gray-400 flex-shrink-0">
                  = {formatMinutes(hoursStrToMinutes(hoursInput))}
                </span>
              )}
            </div>

            {/* Jeu purement multijoueur → pas de complétion naturelle */}
            {isPureMulti ? (
              <div className="flex items-start gap-2.5 bg-slate-800/60 border border-slate-700 rounded-xl px-3.5 py-3">
                <span className="text-lg flex-shrink-0">♾️</span>
                <div>
                  <p className="text-xs font-semibold text-gray-300">Jeu sans fin définie</p>
                  <p className="text-xs text-gray-500 mt-0.5">Entre tes heures librement — pas de durée de référence pour ce type de jeu.</p>
                </div>
              </div>
            ) : (
              <>
                {/* Suggestion intelligente basée sur le statut */}
                {preset !== null && (
                  <button
                    onClick={() => setHoursInput(minutesToHoursStr(preset))}
                    className="w-full flex items-center justify-between text-sm bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 hover:border-blue-400/50 rounded-xl px-4 py-2.5 transition-colors group mb-2"
                  >
                    <span className="text-blue-300 group-hover:text-blue-200">
                      💡 Suggestion pour « {STATUS_SHORT[status]} »
                    </span>
                    <span className="font-mono text-blue-400 font-bold">{formatMinutes(preset)}</span>
                  </button>
                )}

                {/* Toutes les suggestions HLTB si disponibles */}
                {hasHltb && (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs text-gray-600 mb-0.5">Données HowLongToBeat :</p>
                    {ttbSides && (
                      <button onClick={() => setHoursInput(minutesToHoursStr(ttbSides))}
                        className="flex items-center justify-between text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-slate-500 rounded-lg px-3 py-2 transition-colors group">
                        <span className="text-gray-400 group-hover:text-white">⚡ Rush</span>
                        <span className="font-mono text-blue-300">{formatMinutes(ttbSides)}</span>
                      </button>
                    )}
                    {ttbMain && (
                      <button onClick={() => setHoursInput(minutesToHoursStr(ttbMain))}
                        className="flex items-center justify-between text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-slate-500 rounded-lg px-3 py-2 transition-colors group">
                        <span className="text-gray-400 group-hover:text-white">📖 Histoire principale</span>
                        <span className="font-mono text-blue-400">{formatMinutes(ttbMain)}</span>
                      </button>
                    )}
                    {ttbComp && (
                      <button onClick={() => setHoursInput(minutesToHoursStr(ttbComp))}
                        className="flex items-center justify-between text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-slate-500 rounded-lg px-3 py-2 transition-colors group">
                        <span className="text-gray-400 group-hover:text-white">🏆 100% complétion</span>
                        <span className="font-mono text-yellow-400">{formatMinutes(ttbComp)}</span>
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* ── Speedrun PB ── */}
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">
              🏃 Speedrun PB
              <span className="text-gray-600 font-normal normal-case ml-1">(optionnel)</span>
            </p>
            <div className="flex items-center gap-3">
              <input
                type="text"
                value={speedrun}
                onChange={(e) => setSpeedrun(e.target.value)}
                placeholder="HH:MM:SS"
                className="flex-1 bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-white font-mono placeholder-gray-600 focus:outline-none focus:border-orange-500 transition-colors"
              />
              <a href={`https://www.speedrun.com/search?q=${encodeURIComponent(g.title)}`}
                target="_blank" rel="noopener noreferrer"
                className="text-xs text-orange-400 hover:underline flex-shrink-0 whitespace-nowrap">
                speedrun.com →
              </a>
            </div>
            <p className="text-xs text-gray-600 mt-1.5">Format : HH:MM:SS — ex: 01:23:45</p>
          </div>

          {/* ── Plateforme possédée ── */}
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">🖥️ Plateforme possédée</p>
            {(() => {
              // Plateformes disponibles pour ce jeu (parsées depuis la chaîne stockée)
              const rawPlats = g.platform?.split(',').map((p) => p.trim()).filter(Boolean) ?? [];
              // Versions courtes pour l'affichage — on mappe avec shortPlatforms
              const platformOptions = rawPlats.length > 0 ? rawPlats : [];
              return (
                <div className="flex flex-col gap-2">
                  {platformOptions.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {/* Bouton "Non précisé" */}
                      <button
                        onClick={() => setOwnedPlatform('')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                          ownedPlatform === ''
                            ? 'bg-slate-600 border-slate-500 text-white'
                            : 'border-slate-700 text-gray-500 hover:border-slate-500 hover:text-gray-300'
                        }`}
                      >
                        —
                      </button>
                      {platformOptions.map((p) => {
                        const shorts = shortPlatforms(p);
                        const label  = shorts[0] ?? p;
                        const isSelected = ownedPlatform === p;
                        return (
                          <button
                            key={p}
                            onClick={() => setOwnedPlatform(isSelected ? '' : p)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                              isSelected
                                ? 'bg-blue-600 border-blue-500 text-white shadow-lg'
                                : 'border-slate-700 text-gray-400 hover:border-slate-500 hover:text-white bg-slate-800/60'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    /* Fallback si aucune plateforme connue : champ libre */
                    <input
                      type="text"
                      value={ownedPlatform}
                      onChange={(e) => setOwnedPlatform(e.target.value)}
                      placeholder="PC, PS5, Switch…"
                      className="bg-slate-800 border border-slate-600 rounded-xl px-4 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-blue-500 transition-colors"
                    />
                  )}
                  {ownedPlatform && (
                    <p className="text-xs text-blue-400">
                      Possédé sur : <strong>{shortPlatforms(ownedPlatform)[0] ?? ownedPlatform}</strong>
                    </p>
                  )}
                </div>
              );
            })()}
          </div>

          {/* ── Note ── */}
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">Note personnelle</p>
            <div className="flex gap-1.5 flex-wrap">
              {[1,2,3,4,5,6,7,8,9,10].map((n) => (
                <button key={n} onClick={() => setRating(rating === n ? '' : n)}
                  className={`w-10 h-10 rounded-xl text-sm font-bold transition-all ${
                    n === rating
                      ? n >= 8 ? 'bg-green-500 text-white scale-110 shadow-lg'
                        : n >= 5 ? 'bg-yellow-500 text-slate-900 scale-110 shadow-lg'
                        : 'bg-red-500 text-white scale-110 shadow-lg'
                      : 'bg-slate-700 text-gray-400 hover:bg-slate-600 hover:text-white'
                  }`}>
                  {n}
                </button>
              ))}
              {rating !== '' && (
                <button onClick={() => setRating('')}
                  className="text-xs text-gray-500 hover:text-gray-300 px-2 transition-colors">
                  Effacer
                </button>
              )}
            </div>
          </div>

          {/* ── Publier comme review ── */}
          {rating !== '' && (
            <div className="flex items-center gap-3 -mt-2">
              <button
                disabled={reviewPublishing}
                onClick={async () => {
                  setReviewPublishing(true);
                  setReviewMsg('');
                  try {
                    await gamesApi.upsertReview(entry.game.id, Number(rating), notes, false);
                    setReviewMsg('✅ Review publiée !');
                  } catch (err: any) {
                    setReviewMsg(`❌ ${err.message ?? 'Erreur'}`);
                  } finally {
                    setReviewPublishing(false);
                  }
                }}
                className="flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-xl bg-violet-600/15 hover:bg-violet-600/30 border border-violet-600/40 text-violet-300 transition-all disabled:opacity-50"
              >
                {reviewPublishing ? (
                  <span className="w-3 h-3 border border-violet-400 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span>📢</span>
                )}
                Publier comme review
              </button>
              {reviewMsg && (
                <span className="text-xs text-gray-400">{reviewMsg}</span>
              )}
            </div>
          )}

          {/* ── Notes texte ── */}
          <div>
            <p className="text-xs text-gray-500 uppercase tracking-wider mb-2">Notes</p>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Tes impressions, où tu en es, astuces..."
              className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-white text-sm resize-none focus:outline-none focus:border-blue-500 transition-colors placeholder-gray-600"
            />
          </div>

          {/* ── Mes listes ── */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-gray-500 uppercase tracking-wider">📋 Mes listes</p>
              <Link href="/lists" className="text-xs text-violet-400 hover:text-violet-300 transition-colors">
                Gérer →
              </Link>
            </div>
            {myLists.length === 0 ? (
              <div className="bg-slate-800/60 border border-slate-700 rounded-xl px-4 py-3 text-center">
                <p className="text-xs text-gray-500">Aucune liste créée</p>
                <Link href="/lists" className="text-xs text-violet-400 hover:underline mt-1 block">
                  Créer ma première liste →
                </Link>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {myLists.map((lst) => {
                  const inList = listsInGame.has(lst.id);
                  const isLoading = listLoading === lst.id;
                  return (
                    <button
                      key={lst.id}
                      disabled={isLoading}
                      onClick={async () => {
                        setListLoading(lst.id);
                        try {
                          if (inList) {
                            await listsApi.removeItem(lst.id, entry.game.id);
                            setListsInGame((prev) => { const s = new Set(prev); s.delete(lst.id); return s; });
                          } else {
                            await listsApi.addItem(lst.id, entry.game.id);
                            setListsInGame((prev) => new Set([...prev, lst.id]));
                          }
                        } catch { /* déjà présent ou erreur */ }
                        finally { setListLoading(null); }
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border text-sm transition-all text-left ${
                        inList
                          ? 'bg-violet-600/15 border-violet-600/40 text-violet-300'
                          : 'border-slate-700 text-gray-400 hover:border-slate-500 hover:text-white bg-slate-800/40'
                      }`}
                    >
                      {/* Checkbox visuel */}
                      <div className={`w-4 h-4 rounded flex-shrink-0 border flex items-center justify-center transition-colors ${
                        inList ? 'bg-violet-600 border-violet-500' : 'border-slate-600'
                      }`}>
                        {inList && <span className="text-[10px] text-white leading-none">✓</span>}
                        {isLoading && <div className="w-2.5 h-2.5 border border-violet-400 border-t-transparent rounded-full animate-spin" />}
                      </div>
                      <span className="flex-1 truncate font-medium">{lst.title}</span>
                      <span className="text-xs text-gray-600 flex-shrink-0">{lst._count.items}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer sticky */}
        <div className="flex flex-col gap-2 p-4 border-t border-slate-700/60 bg-slate-900/95 backdrop-blur flex-shrink-0">
          <button onClick={handleSave} disabled={saving}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold py-3 rounded-xl transition-colors shadow-lg shadow-blue-900/30">
            {saving ? '...' : '💾 Sauvegarder'}
          </button>
          <button onClick={() => onRemove(entry.id, g.title)}
            className="w-full text-sm text-red-400 hover:text-white hover:bg-red-700 border border-red-900/50 hover:border-red-600 font-semibold py-2.5 rounded-xl transition-all">
            🗑️ Retirer de ma bibliothèque
          </button>
        </div>
      </div>
    </>
  );
}

// ─── LibraryGrid — vue grille avec stagger anime.js ──────────────────────────

function LibraryGrid({
  filtered, selectMode, selected, toggleSelect, coverSrc, setEditEntry, removeEntry,
}: {
  filtered:     GameEntry[];
  selectMode:   boolean;
  selected:     Set<string>;
  toggleSelect: (id: string) => void;
  coverSrc:     (url: string | null) => string | null;
  setEditEntry: (e: GameEntry | null) => void;
  removeEntry:  (id: string, title: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    // Anime uniquement les tuiles pas encore animées (data-animated absent)
    const tiles = Array.from(grid.querySelectorAll<HTMLElement>('.game-tile-lib, [data-tile]'))
      .filter((el) => !el.dataset.animated);
    if (tiles.length === 0) return;
    tiles.forEach((el) => { el.dataset.animated = '1'; });
    import('animejs').then(({ animate, stagger }) => {
      animate(tiles, {
        opacity : [0, 1],
        y       : [16, 0],
        duration: 450,
        ease    : 'outExpo',
        delay   : stagger(30),
      });
    });
  }); // tourne à chaque render pour attraper les nouvelles tuiles après filtrage

  return (
    <div
      ref={gridRef}
      className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3"
      style={{ overflow: 'visible' }}
    >
      {filtered.map((entry) => {
        const src   = coverSrc(entry.game.coverUrl);
        const isSel = selected.has(entry.id);
        return (
          <div
            key={entry.id}
            data-tile="1"
            style={{ opacity: 0 }}
            className={`group relative${!selectMode ? ' game-tile-lib' : ''}`}
          >
            {selectMode && (
              <button
                onClick={() => toggleSelect(entry.id)}
                className={`absolute top-1 left-1 z-10 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                  isSel ? 'bg-blue-500 border-blue-500' : 'border-slate-400 bg-slate-900/80'
                }`}
              >
                {isSel && <span className="text-white text-[10px] font-bold">✓</span>}
              </button>
            )}
            <Link
              href={`/games/${entry.game.id}`}
              onClick={(e) => selectMode && e.preventDefault()}
              className={`block relative aspect-[3/4] bg-slate-800 rounded-xl overflow-hidden transition-all duration-300 ${
                isSel ? 'ring-2 ring-blue-500' : STATUS_GLOW[entry.status] ?? ''
              } ${entry.status === 'DROPPED' ? 'grayscale-[0.3]' : ''}`}
            >
              {src
                ? <Image src={src} alt={entry.game.title} fill className="object-cover" sizes="160px" unoptimized />
                : <div className="w-full h-full flex items-center justify-center text-gray-600 text-2xl">👾</div>
              }
              {entry.status === 'FULL_COMPLETED' && (
                <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl">
                  <div className="shimmer-gold absolute inset-0" />
                </div>
              )}
              {entry.status === 'PLAYING' && (
                <div className="absolute inset-0 rounded-xl pointer-events-none playing-ring" />
              )}
              <div className={`absolute bottom-0 left-0 right-0 ${STATUS_BAR[entry.status] ?? 'bg-slate-600'} text-white text-[8px] font-bold py-1 text-center tracking-wide`}>
                {STATUS_SHORT[entry.status]}
              </div>
              {!selectMode && (
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/80 to-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-2 gap-2">
                  <div className="flex flex-col gap-0.5 text-[10px] text-gray-200 leading-tight">
                    {(entry.ownedPlatform || entry.game.platform) && (
                      <div className="flex items-center gap-1 truncate">
                        <span className="text-gray-400">🎮</span>
                        <span className="truncate">{entry.ownedPlatform || shortPlatforms(entry.game.platform || '').slice(0,2).join(' · ') || '—'}</span>
                      </div>
                    )}
                    {entry.playTime > 0 && (
                      <div className="flex items-center gap-1">
                        <span className="text-gray-400">⏱️</span>
                        <span>{formatMinutes(entry.playTime)}</span>
                      </div>
                    )}
                    {entry.game.gameModes && (
                      <div className="flex items-center gap-1 truncate">
                        <span className="text-gray-400">👥</span>
                        <span className="truncate">{entry.game.gameModes.split(',').slice(0,2).join(' · ')}</span>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={(e) => { e.preventDefault(); setEditEntry(entry); }}
                    className="w-full text-xs font-bold py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                  >
                    ✏️ Éditer
                  </button>
                </div>
              )}
              {!selectMode && (
                <button
                  onClick={(e) => { e.preventDefault(); removeEntry(entry.id, entry.game.title); }}
                  title="Retirer de la bibliothèque"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 hover:bg-red-600 text-gray-300 hover:text-white text-[10px] font-bold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all z-10"
                >
                  ✕
                </button>
              )}
              {entry.isFavorite && (
                <div className="absolute top-1.5 right-1.5 text-yellow-400 text-sm group-hover:opacity-0 transition-opacity">★</div>
              )}
              {entry.rating && (
                <div className={`absolute top-1.5 left-1.5 text-[9px] font-black px-1 py-0.5 rounded ${entry.rating >= 8 ? 'bg-green-600' : entry.rating >= 5 ? 'bg-yellow-600' : 'bg-red-600'} text-white`}>
                  {entry.rating}
                </div>
              )}
            </Link>
            <p className="text-[10px] text-gray-400 mt-1 truncate leading-tight" title={entry.game.title}>
              {entry.game.title}
            </p>
          </div>
        );
      })}
    </div>
  );
}

// ─── Page principale ──────────────────────────────────────────────────────────

export default function LibraryPage() {
  const router   = useRouter();
  const user     = getUser();
  const [data,           setData]        = useState<LibraryData | null>(null);
  const [loading,        setLoading]     = useState(true);
  const [filterStatus,   setFilter]      = useState('ALL');
  const [search,         setSearch]      = useState('');
  const [editEntry,      setEditEntry]   = useState<GameEntry | null>(null);
  const [selected,       setSelected]    = useState<Set<string>>(new Set());
  const [selectMode,     setSelectMode]  = useState(false);
  const [bulkStatus,     setBulkStatus]  = useState('');
  const [bulkSaving,     setBulkSaving]  = useState(false);
  /** Entrée dont le quick-picker de statut est ouvert */
  const [quickPickId,    setQuickPickId] = useState<string | null>(null);
  /** Affichage : liste ou grille */
  const [viewMode,       setViewMode]    = useState<'list' | 'grid'>('list');
  /** Tri actif */
  const [sortBy,         setSortBy]      = useState<'added' | 'title' | 'rating' | 'time' | 'status'>('added');
  /** Filtre mode de jeu */
  const [filterMode,     setFilterMode]  = useState<'ALL' | 'solo' | 'multi' | 'coop'>('ALL');
  /** Filtres avancés */
  const [filtersOpen,    setFiltersOpen]  = useState(false);
  const [filterGenres,   setFilterGenres] = useState<Set<string>>(new Set());
  const [filterRatingMin, setFilterRatingMin] = useState<number>(1);
  const [filterRatingMax, setFilterRatingMax] = useState<number>(10);
  const [filterHltb,     setFilterHltb]   = useState<'ALL' | 'short' | 'medium' | 'long' | 'very_long'>('ALL');
  const [filterPlatform, setFilterPlatform] = useState<string>('ALL');
  const [filterFav,      setFilterFav]    = useState(false);

  /** Imports */
  const [importsModal,   setImportsModal] = useState(false);
  const [steamModal,     setSteamModal]  = useState(false);
  const [steamInput,     setSteamInput]  = useState('');
  const [steamLoading,   setSteamLoading] = useState(false);
  const [steamResult,    setSteamResult] = useState<{ imported: number; skipped: number; notFound: number; total: number } | null>(null);
  const [steamError,     setSteamError]  = useState<string | null>(null);
  /** Import CSV */
  const [csvModal,       setCsvModal]    = useState(false);
  const [csvParsed,      setCsvParsed]   = useState<Array<{ title: string; status?: string; rating?: number | null; playTime?: number }> | null>(null);
  const [csvFileName,    setCsvFileName] = useState('');
  const [csvLoading,     setCsvLoading]  = useState(false);
  const [csvResult,      setCsvResult]   = useState<{ imported: number; skipped: number; notFound: number; total: number } | null>(null);
  const [csvError,       setCsvError]    = useState<string | null>(null);

  const fetchLibrary = useCallback(async () => {
    try {
      setData(await libraryApi.getMyLibrary() as LibraryData);
    } catch {
      // Le 401 est géré dans apiFetch (auto-logout). Ici on ignore les erreurs réseau/500.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) { router.push('/login?from=library'); return; }
    fetchLibrary();
  }, [user, router, fetchLibrary]);

  const handleCsvFile = (file: File) => {
    setCsvFileName(file.name);
    setCsvResult(null);
    setCsvError(null);
    setCsvParsed(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = (ev.target?.result as string) ?? '';
        // Détecte le séparateur (;  ou ,)
        const firstLine = text.split('\n')[0] ?? '';
        const sep = firstLine.split(';').length > firstLine.split(',').length ? ';' : ',';

        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.length < 2) { setCsvError('Le fichier semble vide.'); return; }

        // Headers : normalise en lowercase sans BOM
        const headers = lines[0]
          .replace(/^﻿/, '')
          .split(sep)
          .map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());

        // Colonnes reconnues
        const col = (names: string[]) => {
          const idx = names.map((n) => headers.indexOf(n)).find((i) => i >= 0);
          return idx ?? -1;
        };
        const iTitle   = col(['titre', 'title', 'name', 'nom', 'jeu', 'game']);
        const iStatus  = col(['statut', 'status', 'état', 'etat']);
        const iRating  = col(['note', 'rating', 'score', 'notation']);
        const iHours   = col(['heures', 'hours', 'temps', 'time', 'playtime', 'play_time']);

        if (iTitle < 0) { setCsvError('Colonne "titre" introuvable. Assure-toi que ton CSV a une colonne titre, title ou name.'); return; }

        const unquote = (v: string) => v.trim().replace(/^"|"$/g, '');

        const parsed = lines.slice(1).map((line) => {
          const cells = line.split(sep).map(unquote);
          const title  = cells[iTitle]  ?? '';
          const status = iStatus  >= 0 ? (cells[iStatus]  ?? '') : undefined;
          const rRaw   = iRating  >= 0 ? parseFloat(cells[iRating]  ?? '') : NaN;
          const hRaw   = iHours   >= 0 ? parseFloat(cells[iHours]   ?? '') : NaN;
          return {
            title,
            status:   status || undefined,
            rating:   !isNaN(rRaw) ? rRaw : null,
            playTime: !isNaN(hRaw) ? hRaw : undefined,
          };
        }).filter((r) => r.title.trim().length > 0);

        if (!parsed.length) { setCsvError('Aucun jeu trouvé dans le fichier.'); return; }
        setCsvParsed(parsed);
      } catch {
        setCsvError('Erreur de lecture du fichier.');
      }
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleCsvImport = async () => {
    if (!csvParsed?.length) return;
    setCsvLoading(true);
    setCsvError(null);
    try {
      const result = await libraryApi.importCsv(csvParsed);
      setCsvResult(result);
      if (result.imported > 0) fetchLibrary();
    } catch (e: any) {
      setCsvError(e.message ?? 'Erreur lors de l\'import');
    } finally {
      setCsvLoading(false);
    }
  };

  const handleExport = () => {
    if (!data?.entries.length) return;

    const STATUS_EXPORT: Record<string, string> = {
      WISHLIST: 'Wishlist', BACKLOG: 'Backlog', PLAYING: 'En cours',
      COMPLETED: 'Terminé', DROPPED: 'Abandonné', FULL_COMPLETED: 'Platine',
    };

    const rows = data.entries.map((e) => {
      let genres = '';
      try { genres = JSON.parse(e.game.genres ?? '[]').join(', '); } catch {}
      return {
        titre:              e.game.title,
        statut:             STATUS_EXPORT[e.status] ?? e.status,
        note:               e.rating ?? '',
        heures:             e.playTime > 0 ? +(e.playTime / 60).toFixed(1) : '',
        plateforme_possede: e.ownedPlatform ?? '',
        plateformes_dispo:  e.game.platform ?? '',
        developpeur:        e.game.developer ?? '',
        editeur:            e.game.publisher ?? '',
        genres,
        favori:             e.isFavorite ? 'Oui' : 'Non',
        notes_perso:        (e.notes ?? '').replace(/\n/g, ' '),
        date_ajout:         new Date(e.addedAt).toLocaleDateString('fr-FR'),
      };
    });

    const headers = [
      'titre', 'statut', 'note', 'heures',
      'plateforme_possede', 'plateformes_dispo',
      'developpeur', 'editeur', 'genres',
      'favori', 'notes_perso', 'date_ajout',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const content = [
      headers.join(';'),
      ...rows.map((r) => headers.map((h) => escape(r[h as keyof typeof r])).join(';')),
    ].join('\n');

    const date = new Date().toISOString().split('T')[0];
    const blob = new Blob(['﻿' + content], { type: 'text/csv;charset=utf-8' }); // BOM Excel
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `gametracker-bibliotheque-${date}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSteamImport = async () => {
    if (!steamInput.trim()) return;
    setSteamLoading(true);
    setSteamResult(null);
    setSteamError(null);
    try {
      const result = await libraryApi.importSteam(steamInput.trim());
      setSteamResult(result);
      if (result.imported > 0) fetchLibrary(); // rafraîchit la bibliothèque
    } catch (e: any) {
      setSteamError(e.message ?? 'Erreur lors de l\'import');
    } finally {
      setSteamLoading(false);
    }
  };

  // ── Sauvegarde complète (panel) — mise à jour optimiste sans refetch ──
  const saveEntry = async (entryId: string, formData: object) => {
    const updated = await libraryApi.updateEntry(entryId, formData);
    // Mise à jour optimiste : remplace l'entrée localement sans refetch
    setData((prev) => {
      if (!prev) return prev;
      const entries = prev.entries.map((e) => e.id === entryId ? { ...e, ...updated } : e);
      const totalPlayTime = entries.reduce((acc, e) => acc + e.playTime, 0);
      const byStatus = entries.reduce(
        (acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; },
        {} as Record<string, number>,
      );
      return { ...prev, entries, stats: { ...prev.stats, totalPlayTime, byStatus } };
    });
    // Confetti si passage en Platine !
    if ((formData as any).status === 'FULL_COMPLETED') {
      import('canvas-confetti').then(({ default: confetti }) => {
        confetti({ particleCount: 140, spread: 85, origin: { y: 0.55 }, colors: ['#f59e0b','#fbbf24','#fcd34d','#ffffff','#a78bfa'] });
      }).catch(() => {});
    }
  };

  // ── Changement de statut rapide (depuis le badge) ──
  const quickSaveStatus = async (entry: GameEntry, newStatus: string) => {
    if (newStatus === entry.status) return;
    // Optimiste : màj locale immédiate
    setData((prev) => {
      if (!prev) return prev;
      const byStatus = { ...prev.stats.byStatus };
      byStatus[entry.status] = (byStatus[entry.status] ?? 1) - 1;
      byStatus[newStatus]    = (byStatus[newStatus] ?? 0) + 1;
      return {
        ...prev,
        entries: prev.entries.map((e) => e.id === entry.id ? { ...e, status: newStatus } : e),
        stats: { ...prev.stats, byStatus },
      };
    });
    try {
      await libraryApi.updateEntry(entry.id, { status: newStatus });
      // Confetti si passage en Platine !
      if (newStatus === 'FULL_COMPLETED') {
        import('canvas-confetti').then(({ default: confetti }) => {
          confetti({ particleCount: 140, spread: 85, origin: { y: 0.55 }, colors: ['#f59e0b','#fbbf24','#fcd34d','#ffffff','#a78bfa'] });
        }).catch(() => {});
      }
    } catch {
      // Rollback si erreur
      fetchLibrary();
    }
  };

  const removeEntry = async (entryId: string, title: string) => {
    if (!confirm(`Retirer "${title}" de ta bibliothèque ?`)) return;
    await libraryApi.removeEntry(entryId);
    setEditEntry(null);
    setData((prev) => {
      if (!prev) return prev;
      const removed = prev.entries.find((e) => e.id === entryId);
      const byStatus = { ...prev.stats.byStatus };
      if (removed) byStatus[removed.status] = (byStatus[removed.status] ?? 1) - 1;
      return {
        ...prev,
        entries: prev.entries.filter((e) => e.id !== entryId),
        stats: { ...prev.stats, total: prev.stats.total - 1, byStatus },
      };
    });
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const clearSelection = () => { setSelected(new Set()); setSelectMode(false); };

  const bulkApply = async () => {
    if (!bulkStatus || !selected.size) return;
    setBulkSaving(true);
    try {
      await libraryApi.updateBulkStatus([...selected], bulkStatus);
      // Mise à jour optimiste
      setData((prev) => {
        if (!prev) return prev;
        const byStatus = { ...prev.stats.byStatus };
        const selArr = [...selected];
        prev.entries.forEach((e) => {
          if (selArr.includes(e.id)) {
            byStatus[e.status] = (byStatus[e.status] ?? 1) - 1;
            byStatus[bulkStatus] = (byStatus[bulkStatus] ?? 0) + 1;
          }
        });
        return {
          ...prev,
          entries: prev.entries.map((e) => selArr.includes(e.id) ? { ...e, status: bulkStatus } : e),
          stats: { ...prev.stats, byStatus },
        };
      });
      clearSelection();
      setBulkStatus('');
    } finally {
      setBulkSaving(false);
    }
  };

  const bulkDelete = async () => {
    if (!confirm(`Supprimer ${selected.size} jeu(x) de ta bibliothèque ?`)) return;
    await Promise.all([...selected].map((id) => libraryApi.removeEntry(id)));
    setData((prev) => {
      if (!prev) return prev;
      const selArr = [...selected];
      const byStatus = { ...prev.stats.byStatus };
      prev.entries.forEach((e) => {
        if (selArr.includes(e.id)) byStatus[e.status] = (byStatus[e.status] ?? 1) - 1;
      });
      return {
        ...prev,
        entries: prev.entries.filter((e) => !selArr.includes(e.id)),
        stats: { ...prev.stats, total: prev.stats.total - selArr.length, byStatus },
      };
    });
    clearSelection();
  };

  // Genres et plateformes disponibles dans la bibliothèque (pour les chips)
  const availableGenres = useMemo(() => {
    const set = new Set<string>();
    (data?.entries ?? []).forEach((e) => {
      try { (JSON.parse(e.game.genres ?? '[]') as string[]).forEach((g) => set.add(g)); } catch {}
    });
    return [...set].sort((a, b) => a.localeCompare(b, 'fr'));
  }, [data?.entries]);

  const availablePlatforms = useMemo(() => {
    const set = new Set<string>();
    (data?.entries ?? []).forEach((e) => { if (e.ownedPlatform) set.add(e.ownedPlatform); });
    return [...set].sort((a, b) => a.localeCompare(b, 'fr'));
  }, [data?.entries]);

  const activeFilterCount = [
    filterGenres.size > 0,
    filterRatingMin > 1 || filterRatingMax < 10,
    filterHltb !== 'ALL',
    filterPlatform !== 'ALL',
    filterFav,
  ].filter(Boolean).length;

  const resetFilters = () => {
    setFilterGenres(new Set());
    setFilterRatingMin(1);
    setFilterRatingMax(10);
    setFilterHltb('ALL');
    setFilterPlatform('ALL');
    setFilterFav(false);
  };

  const filtered = useMemo(
    () => (data?.entries ?? [])
      .filter((e) => {
        if (filterStatus !== 'ALL' && e.status !== filterStatus) return false;
        if (search.trim() && !e.game.title.toLowerCase().includes(search.trim().toLowerCase())) return false;
        if (filterFav && !e.isFavorite) return false;

        // Mode de jeu
        if (filterMode !== 'ALL') {
          const modes = e.game.gameModes?.toLowerCase() ?? '';
          if (filterMode === 'solo')  { if (e.game.gameModes && !modes.includes('single')) return false; }
          if (filterMode === 'multi') { if (!modes.includes('multiplayer') && !modes.includes('mmo') && !modes.includes('battle royale')) return false; }
          if (filterMode === 'coop')  { if (!modes.includes('co-op') && !modes.includes('coop') && !modes.includes('co-operative') && !modes.includes('split')) return false; }
        }

        // Genres (au moins un genre sélectionné doit matcher)
        if (filterGenres.size > 0) {
          let gameGenres: string[] = [];
          try { gameGenres = JSON.parse(e.game.genres ?? '[]'); } catch {}
          if (!gameGenres.some((g) => filterGenres.has(g))) return false;
        }

        // Note min/max (on ignore les jeux sans note sauf si le filtre est au max)
        if (filterRatingMin > 1 || filterRatingMax < 10) {
          if (e.rating == null) return false;
          if (e.rating < filterRatingMin || e.rating > filterRatingMax) return false;
        }

        // HLTB durée principale
        if (filterHltb !== 'ALL') {
          const hltb = e.game.timeToBeatMain; // minutes
          if (!hltb) return filterHltb === 'short'; // sans données → "court"
          const hours = hltb / 60;
          if (filterHltb === 'short'     && hours >= 10)  return false;
          if (filterHltb === 'medium'    && (hours < 10  || hours >= 30)) return false;
          if (filterHltb === 'long'      && (hours < 30  || hours >= 80)) return false;
          if (filterHltb === 'very_long' && hours < 80)  return false;
        }

        // Plateforme possédée
        if (filterPlatform !== 'ALL' && e.ownedPlatform !== filterPlatform) return false;

        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'title':   return a.game.title.localeCompare(b.game.title, 'fr', { sensitivity: 'base' });
          case 'rating':  return (b.rating ?? -1) - (a.rating ?? -1);
          case 'time':    return b.playTime - a.playTime;
          case 'status':  return ALL_STATUSES.indexOf(a.status) - ALL_STATUSES.indexOf(b.status);
          default:        return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
        }
      }),
    [data?.entries, filterStatus, search, filterMode, sortBy, filterGenres, filterRatingMin, filterRatingMax, filterHltb, filterPlatform, filterFav],
  );

  const selectAll = useCallback(
    () => setSelected(new Set(filtered.map((e) => e.id))),
    [filtered],
  );

  if (loading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-gray-400">Chargement...</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">

        {/* ── Header ── */}
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6 sm:mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">Ma Bibliothèque</h1>
            <p className="text-gray-500 mt-1 text-sm">@{user?.username}</p>
            <Link href="/library/stats" className="inline-flex items-center gap-1 mt-1.5 text-xs text-violet-400 hover:text-violet-300 transition-colors">
              📊 Voir mes statistiques →
            </Link>
          </div>
          {data && (
            <div className="flex gap-4 sm:gap-6 text-center">
              <div>
                <p className="text-xl sm:text-2xl font-black text-blue-400">{data.stats.total}</p>
                <p className="text-xs text-gray-500">Jeux</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-black text-green-400">{formatMinutes(data.stats.totalPlayTime)}</p>
                <p className="text-xs text-gray-500">Joués</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-black text-yellow-400">
                  {(data.stats.byStatus['COMPLETED'] || 0) + (data.stats.byStatus['FULL_COMPLETED'] || 0)}
                </p>
                <p className="text-xs text-gray-500">Terminés</p>
              </div>
            </div>
          )}
        </div>

        {/* ── Barre de filtres par statut (scroll horizontal sur mobile) ── */}
        <div className="flex gap-2 mb-4 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          <button
            onClick={() => setFilter('ALL')}
            className={`flex-shrink-0 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
              filterStatus === 'ALL' ? 'bg-white text-slate-900' : 'bg-slate-800 text-gray-400 hover:bg-slate-700 hover:text-white border border-slate-700'
            }`}
          >
            Tout ({data?.stats.total ?? 0})
          </button>
          {ALL_STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`flex-shrink-0 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                filterStatus === s ? `${STATUS_COLORS[s]} text-white` : 'bg-slate-800 text-gray-400 hover:bg-slate-700 hover:text-white border border-slate-700'
              }`}
            >
              {STATUS_EMOJIS[s]} <span className="hidden sm:inline">{STATUS_SHORT[s]} </span>({data?.stats.byStatus[s] ?? 0})
            </button>
          ))}
        </div>

        {/* ── Recherche + outils ── */}
        <div className="flex flex-wrap gap-2 sm:gap-3 mb-6">
          <input
            type="text"
            placeholder="Rechercher un jeu..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-[160px] bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 text-sm transition-colors"
          />

          {/* Tri */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-gray-300 focus:outline-none focus:border-blue-500 transition-colors"
          >
            <option value="added">📅 Date ajout</option>
            <option value="title">🔤 A → Z</option>
            <option value="status">📊 Statut</option>
            <option value="rating">⭐ Note</option>
            <option value="time">⏱ Temps joué</option>
          </select>

          {/* Filtre mode de jeu */}
          <div className="flex rounded-xl overflow-hidden border border-slate-700 flex-shrink-0">
            {([
              { key: 'ALL',   label: 'Tous',  title: 'Tous les jeux'  },
              { key: 'solo',  label: '🎮',    title: 'Solo'           },
              { key: 'multi', label: '👥',    title: 'Multijoueur'    },
              { key: 'coop',  label: '🤝',    title: 'Coopératif'     },
            ] as const).map((opt) => (
              <button key={opt.key} onClick={() => setFilterMode(opt.key)} title={opt.title}
                className={`px-3 py-2.5 text-xs font-semibold transition-colors ${
                  filterMode === opt.key
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-gray-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Toggle vue liste / grille */}
          <div className="flex rounded-xl overflow-hidden border border-slate-700">
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-2 text-sm transition-colors ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-gray-400 hover:text-white'}`}
              title="Vue liste"
            >
              ☰
            </button>
            <button
              onClick={() => setViewMode('grid')}
              className={`px-3 py-2 text-sm transition-colors ${viewMode === 'grid' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-gray-400 hover:text-white'}`}
              title="Vue grille"
            >
              ⊞
            </button>
          </div>

          {/* Mode sélection */}
          <button
            onClick={() => { setSelectMode((v) => !v); if (selectMode) clearSelection(); }}
            className={`px-3 sm:px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
              selectMode ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-800 text-gray-400 hover:text-white border-slate-700'
            }`}
          >
            {selectMode ? `✓ (${selected.size})` : '☐ Sélectionner'}
          </button>

          {/* Filtres avancés */}
          <button
            onClick={() => setFiltersOpen((v) => !v)}
            className={`relative px-3 sm:px-4 py-2 rounded-xl text-sm font-semibold border transition-colors flex items-center gap-1.5 ${
              filtersOpen || activeFilterCount > 0
                ? 'bg-violet-600/20 border-violet-500 text-violet-300'
                : 'bg-slate-800 border-slate-700 text-gray-400 hover:text-white'
            }`}
          >
            ⚙️ Filtres
            {activeFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-violet-500 text-white text-[10px] font-black flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Export CSV */}
          <button
            onClick={handleExport}
            className="px-3 sm:px-4 py-2 rounded-xl text-sm font-semibold border border-slate-700 bg-slate-800 text-gray-400 hover:text-white hover:border-slate-500 transition-colors flex items-center gap-1.5"
          >
            ↑ Exporter CSV
          </button>

          {/* Imports */}
          <button
            onClick={() => setImportsModal(true)}
            className="px-3 sm:px-4 py-2 rounded-xl text-sm font-semibold border border-slate-700 bg-slate-800 text-gray-400 hover:text-white hover:border-violet-500 transition-colors flex items-center gap-1.5"
          >
            ⬇️ Importer
          </button>
        </div>

        {/* ── Panneau filtres avancés ── */}
        {filtersOpen && (
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 mb-4 space-y-4">

            {/* Header */}
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-gray-300">Filtres avancés</p>
              <div className="flex items-center gap-3">
                {activeFilterCount > 0 && (
                  <button onClick={resetFilters} className="text-xs text-violet-400 hover:text-violet-300 transition-colors">
                    Réinitialiser ({activeFilterCount})
                  </button>
                )}
                <span className="text-xs text-gray-500">{filtered.length} résultat{filtered.length > 1 ? 's' : ''}</span>
              </div>
            </div>

            {/* Genres */}
            {availableGenres.length > 0 && (
              <div>
                <p className="text-xs text-gray-500 mb-2 font-medium uppercase tracking-wider">Genres</p>
                <div className="flex flex-wrap gap-1.5">
                  {availableGenres.map((g) => (
                    <button
                      key={g}
                      onClick={() => setFilterGenres((prev) => {
                        const next = new Set(prev);
                        next.has(g) ? next.delete(g) : next.add(g);
                        return next;
                      })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                        filterGenres.has(g)
                          ? 'bg-violet-600 text-white border border-violet-500'
                          : 'bg-slate-700/60 text-gray-400 border border-slate-700 hover:border-slate-500 hover:text-white'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

              {/* Note min/max */}
              <div>
                <p className="text-xs text-gray-500 mb-2 font-medium uppercase tracking-wider">Note ★</p>
                <div className="flex items-center gap-2">
                  <select
                    value={filterRatingMin}
                    onChange={(e) => setFilterRatingMin(Number(e.target.value))}
                    className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-2 py-1.5 text-sm text-white focus:outline-none focus:border-violet-500"
                  >
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                  <span className="text-gray-500 text-xs">à</span>
                  <select
                    value={filterRatingMax}
                    onChange={(e) => setFilterRatingMax(Number(e.target.value))}
                    className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-2 py-1.5 text-sm text-white focus:outline-none focus:border-violet-500"
                  >
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* HLTB */}
              <div>
                <p className="text-xs text-gray-500 mb-2 font-medium uppercase tracking-wider">Durée (HLTB)</p>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    { key: 'ALL',       label: 'Tous' },
                    { key: 'short',     label: '< 10h' },
                    { key: 'medium',    label: '10–30h' },
                    { key: 'long',      label: '30–80h' },
                    { key: 'very_long', label: '80h+' },
                  ] as const).map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => setFilterHltb(key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                        filterHltb === key
                          ? 'bg-violet-600 text-white border border-violet-500'
                          : 'bg-slate-700/60 text-gray-400 border border-slate-700 hover:border-slate-500 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Plateforme + Favoris */}
              <div className="space-y-3">
                {availablePlatforms.length > 0 && (
                  <div>
                    <p className="text-xs text-gray-500 mb-2 font-medium uppercase tracking-wider">Ma plateforme</p>
                    <select
                      value={filterPlatform}
                      onChange={(e) => setFilterPlatform(e.target.value)}
                      className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2 py-1.5 text-sm text-white focus:outline-none focus:border-violet-500"
                    >
                      <option value="ALL">Toutes</option>
                      {availablePlatforms.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                )}
                <label className="flex items-center gap-2 cursor-pointer group">
                  <div
                    onClick={() => setFilterFav((v) => !v)}
                    className={`w-9 h-5 rounded-full transition-colors flex-shrink-0 ${filterFav ? 'bg-yellow-500' : 'bg-slate-600'}`}
                  >
                    <div className={`w-4 h-4 bg-white rounded-full mt-0.5 transition-transform ${filterFav ? 'translate-x-4 ml-0.5' : 'translate-x-0.5'}`} />
                  </div>
                  <span className="text-xs text-gray-400 group-hover:text-white transition-colors">Favoris seulement ★</span>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* ── Liste / Grille ── */}
        {filtered.length === 0 ? (
          <div className="text-center py-20 text-gray-500">
            <p className="text-5xl mb-4">🎮</p>
            <p className="text-lg">Aucun jeu dans cette catégorie.</p>
            <Link href="/" className="text-blue-400 hover:underline mt-2 inline-block">
              Rechercher des jeux
            </Link>
          </div>
        ) : viewMode === 'grid' ? (
          /* ── Vue Grille ── */
          <LibraryGrid
            filtered={filtered}
            selectMode={selectMode}
            selected={selected}
            toggleSelect={toggleSelect}
            coverSrc={coverSrc}
            setEditEntry={setEditEntry}
            removeEntry={removeEntry}
          />
        ) : (
          /* ── Vue Liste ── */
          <div className="flex flex-col gap-2">
            {filtered.map((entry) => {
              const src   = coverSrc(entry.game.coverUrl);
              const isSel = selected.has(entry.id);
              const isQuickOpen = quickPickId === entry.id;

              return (
                <div
                  key={entry.id}
                  onClick={selectMode ? () => toggleSelect(entry.id) : undefined}
                  className={`group flex items-center gap-4 bg-slate-800/60 hover:bg-slate-800 border rounded-2xl px-4 py-3 transition-all ${
                    isSel ? 'border-blue-500 bg-blue-500/10' : 'border-slate-700/60 hover:border-slate-600'
                  } ${selectMode ? 'cursor-pointer' : ''}`}
                >
                  {/* Checkbox (select mode) */}
                  {selectMode && (
                    <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                      isSel ? 'bg-blue-500 border-blue-500' : 'border-slate-500'
                    }`}>
                      {isSel && <span className="text-white text-xs font-bold">✓</span>}
                    </div>
                  )}

                  {/* Cover */}
                  <Link href={`/games/${entry.game.id}`} onClick={(e) => selectMode && e.preventDefault()}
                    className="flex-shrink-0">
                    {src ? (
                      <Image src={src} alt={entry.game.title} width={44} height={60}
                        className="object-cover rounded-xl border border-slate-700/50" unoptimized />
                    ) : (
                      <div className="w-11 h-[60px] bg-slate-700 rounded-xl flex items-center justify-center text-xl">👾</div>
                    )}
                  </Link>

                  {/* Titre + plateforme */}
                  <div className="flex-1 min-w-0">
                    <Link href={`/games/${entry.game.id}`}
                      onClick={(e) => selectMode && e.preventDefault()}
                      className="font-bold text-sm hover:text-blue-400 transition-colors truncate block">
                      {entry.game.title}
                      {entry.isFavorite && <span className="ml-1.5 text-yellow-400 text-xs">★</span>}
                    </Link>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {entry.ownedPlatform ? (
                        <span className="text-[10px] font-bold bg-blue-600/20 text-blue-300 border border-blue-600/30 px-1.5 py-0.5 rounded-md">
                          🖥️ {shortPlatforms(entry.ownedPlatform)[0] ?? entry.ownedPlatform}
                        </span>
                      ) : (
                        <p className="text-xs text-gray-500 truncate">{entry.game.platform || 'Multi'}</p>
                      )}
                    </div>
                  </div>

                  {/* Statut badge — cliquable pour changer rapidement */}
                  {!selectMode && (
                    <div className="relative flex-shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setQuickPickId(isQuickOpen ? null : entry.id);
                        }}
                        className={`flex items-center gap-1 text-xs font-bold px-2 sm:px-2.5 py-1 rounded-full text-white transition-all hover:scale-105 active:scale-95 ${STATUS_COLORS[entry.status]}`}
                        title="Cliquer pour changer le statut"
                      >
                        <span>{STATUS_EMOJIS[entry.status]}</span>
                        <span className="hidden sm:inline">{STATUS_SHORT[entry.status]}</span>
                        <svg viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5" className={`w-2 h-2 transition-transform hidden sm:block ${isQuickOpen ? 'rotate-180' : ''}`}>
                          <path d="M1 1l4 4 4-4"/>
                        </svg>
                      </button>
                      {isQuickOpen && (
                        <QuickStatusPicker
                          current={entry.status}
                          onSelect={(newStatus) => quickSaveStatus(entry, newStatus)}
                          onClose={() => setQuickPickId(null)}
                        />
                      )}
                    </div>
                  )}

                  {/* Statut badge simple en select mode */}
                  {selectMode && (
                    <span className={`text-xs font-bold px-2 sm:px-2.5 py-1 rounded-full text-white flex-shrink-0 ${STATUS_COLORS[entry.status]}`}>
                      {STATUS_EMOJIS[entry.status]} <span className="hidden sm:inline">{STATUS_SHORT[entry.status]}</span>
                    </span>
                  )}

                  {/* Infos compactes */}
                  <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0 text-sm">
                    {entry.playTime > 0 && (
                      <span className="font-mono text-blue-300 text-xs sm:text-sm">{formatMinutes(entry.playTime)}</span>
                    )}
                    {entry.speedrunPB && (
                      <span className="font-mono text-orange-400 text-xs hidden sm:inline" title="Speedrun PB">
                        🏃 {formatSpeedrun(entry.speedrunPB)}
                      </span>
                    )}
                    {entry.rating && (
                      <span className={`font-bold text-xs sm:text-sm ${entry.rating >= 8 ? 'text-green-400' : entry.rating >= 5 ? 'text-yellow-400' : 'text-red-400'}`}>
                        {entry.rating}/10
                      </span>
                    )}
                  </div>

                  {/* Actions — toujours visibles sur mobile (pas de hover), hover sur desktop */}
                  {!selectMode && (
                    <div className="flex gap-1 sm:gap-1.5 flex-shrink-0 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={(e) => { e.stopPropagation(); setEditEntry(entry); setQuickPickId(null); }}
                        className="text-xs text-gray-400 hover:text-white bg-slate-700 hover:bg-slate-600 px-2 sm:px-3 py-1.5 rounded-lg transition-colors"
                        title="Éditer"
                      >
                        ✏️
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); removeEntry(entry.id, entry.game.title); }}
                        className="text-xs text-red-400 hover:text-white bg-slate-700 hover:bg-red-700 px-2 py-1.5 rounded-lg transition-colors"
                        title="Retirer"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div> {/* max-w container */}

      {/* ── Toolbar multi-sélection (flottante en bas) ── */}
      {selectMode && selected.size > 0 && (
        <div className="fixed bottom-4 sm:bottom-6 left-2 right-2 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-30 bg-slate-800 border border-slate-600 rounded-2xl px-3 sm:px-5 py-3 shadow-2xl shadow-black/50 overflow-x-auto">
          <div className="flex items-center gap-2 sm:gap-3 w-max mx-auto">
            <span className="text-sm font-semibold text-blue-400 flex-shrink-0">
              {selected.size} sélectionné{selected.size > 1 ? 's' : ''}
            </span>
            <div className="h-4 w-px bg-slate-600" />

            <button onClick={selectAll}      className="text-xs text-gray-400 hover:text-white transition-colors flex-shrink-0">Tout</button>
            <button onClick={clearSelection} className="text-xs text-gray-400 hover:text-white transition-colors flex-shrink-0">Aucun</button>
            <div className="h-4 w-px bg-slate-600" />

            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="bg-slate-700 border border-slate-600 rounded-lg px-2 sm:px-3 py-1.5 text-sm text-white focus:outline-none flex-shrink-0"
            >
              <option value="">Statut…</option>
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_EMOJIS[s]} {STATUS_SHORT[s]}</option>
              ))}
            </select>
            <button
              onClick={bulkApply}
              disabled={!bulkStatus || bulkSaving}
              className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold px-3 sm:px-4 py-1.5 rounded-lg transition-colors flex-shrink-0"
            >
              {bulkSaving ? '…' : '✓'}
            </button>

            <div className="h-4 w-px bg-slate-600" />
            <button onClick={bulkDelete}
              className="text-red-400 hover:text-white hover:bg-red-700 text-sm px-2 sm:px-3 py-1.5 rounded-lg transition-all flex-shrink-0">
              🗑️
            </button>
            <button onClick={clearSelection} className="text-gray-500 hover:text-gray-300 flex-shrink-0">✕</button>
          </div>
        </div>
      )}

      {/* ── Panel d'édition ── */}
      <EditPanel
        entry={editEntry}
        onClose={() => setEditEntry(null)}
        onSave={saveEntry}
        onRemove={removeEntry}
      />

      {/* ── Modal Imports (sélecteur de plateforme) ── */}
      {importsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-bold">Importer ma bibliothèque</h2>
                <p className="text-xs text-gray-500 mt-0.5">Synchronise tes jeux depuis tes plateformes</p>
              </div>
              <button onClick={() => setImportsModal(false)} className="text-gray-500 hover:text-white transition-colors text-xl leading-none">✕</button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* CSV — disponible */}
              <button
                onClick={() => { setImportsModal(false); setCsvModal(true); setCsvParsed(null); setCsvResult(null); setCsvError(null); setCsvFileName(''); }}
                className="group flex items-center gap-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-green-500/60 rounded-xl p-4 transition-all text-left"
              >
                <div className="w-9 h-9 rounded-lg bg-green-900/50 border border-green-700/50 flex items-center justify-center flex-shrink-0">
                  <span className="text-green-400 font-mono text-xs font-black">CSV</span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">Fichier CSV</p>
                  <p className="text-[11px] text-green-400 font-medium">✓ Disponible</p>
                </div>
              </button>

              {/* Steam — disponible */}
              <button
                onClick={() => { setImportsModal(false); setSteamModal(true); setSteamResult(null); setSteamError(null); setSteamInput(''); }}
                className="group flex items-center gap-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 hover:border-blue-500/60 rounded-xl p-4 transition-all text-left"
              >
                <div className="w-9 h-9 rounded-lg bg-[#1b2838] flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.497 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z"/></svg>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">Steam</p>
                  <p className="text-[11px] text-green-400 font-medium">✓ Disponible</p>
                </div>
              </button>

              {/* PlayStation — bientôt */}
              {[
                { name: 'PlayStation', soon: true, icon: (
                  <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M8.984 2.596v14.47l3.69 1.342V6.72s-.016-.34.33-.34c.347 0 .33.34.33.34v3.29c.82.25 3.05.87 3.05 3.24 0 2.5-1.89 3.48-4.38 2.61V18.2c3.5 1.07 7.38-.16 7.38-4.43 0-4.17-3.5-5.55-4.38-5.87V4.32l-3.69-1.72zm-1.06 10.81c-1.89-.51-3.44-1.64-3.44-3.48 0-1.97 1.36-2.96 3.44-3.35v1.38c-.86.31-1.37.82-1.37 1.97 0 1.15.51 1.82 1.37 2.13v1.35zm0 4.93v-1.35c-2.7-.62-5.37-2.3-5.37-5.11 0-2.83 2.3-4.42 5.37-4.89v1.37c-2.18.39-3.7 1.54-3.7 3.52 0 1.97 1.22 3.34 3.7 3.86v2.6z"/></svg>
                ), bg: 'bg-[#003791]' },
                { name: 'Xbox', soon: true, icon: (
                  <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M4.102 5.481C2.781 6.989 2 8.952 2 11.1c0 3.543 1.94 6.641 4.833 8.329C8.265 16.725 9.99 14.005 12 11.1c2.01 2.905 3.735 5.625 5.167 8.329C20.06 17.741 22 14.643 22 11.1c0-2.148-.781-4.111-2.102-5.619C18.577 7.048 15.674 8 12 8s-6.577-.952-7.898-2.519zm.48-.492C6.578 2.882 9.177 2 12 2s5.422.882 7.418 2.989c0 0-1.757 1.511-7.418 1.511S4.582 4.989 4.582 4.989z"/></svg>
                ), bg: 'bg-[#107C10]' },
                { name: 'Epic Games', soon: true, icon: (
                  <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M3 2h18v18H3V2zm9 2.5v3.5h-3v1.5h3v1.5H9V15h2v-2.5h2V15h2V7.5L13 6v5h-2V6l1-1.5z"/></svg>
                ), bg: 'bg-[#2a2a2a]' },
                { name: 'GOG', soon: true, icon: (
                  <span className="text-sm font-black text-white">GOG</span>
                ), bg: 'bg-[#86328a]' },
                { name: 'Nintendo', soon: true, icon: (
                  <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M8.987 4C6.237 4 4 6.238 4 8.987v6.026C4 17.762 6.237 20 8.987 20h6.026C17.763 20 20 17.762 20 15.013V8.987C20 6.238 17.763 4 15.013 4H8.987zm.013 3h2v5.5l3-5.5h2v10h-2V11.5L11.999 17H10V7z"/></svg>
                ), bg: 'bg-[#E60012]' },
              ].map(({ name, icon, bg }) => (
                <div
                  key={name}
                  className="flex items-center gap-3 bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 opacity-60 cursor-not-allowed"
                >
                  <div className={`w-9 h-9 rounded-lg ${bg} flex items-center justify-center flex-shrink-0`}>
                    {icon}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{name}</p>
                    <p className="text-[11px] text-gray-500">Bientôt disponible</p>
                  </div>
                </div>
              ))}
            </div>

            <p className="text-center text-xs text-gray-600 mt-5">
              D'autres plateformes seront ajoutées prochainement
            </p>
          </div>
        </div>
      )}

      {/* ── Modal Import CSV ── */}
      {csvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-green-900/50 border border-green-700/50 flex items-center justify-center">
                  <span className="text-green-400 font-mono text-[10px] font-black">CSV</span>
                </div>
                <h2 className="text-lg font-bold">Importer depuis un CSV</h2>
              </div>
              <button onClick={() => setCsvModal(false)} className="text-gray-500 hover:text-white transition-colors text-xl leading-none">✕</button>
            </div>

            {!csvResult ? (
              <>
                {/* Info format */}
                <div className="bg-slate-800/60 rounded-xl p-3 mb-4 text-xs text-gray-400 space-y-1">
                  <p className="text-gray-300 font-medium mb-1.5">Colonnes reconnues automatiquement :</p>
                  <p><span className="text-white font-mono">titre</span> / title / name <span className="text-green-400 ml-1">obligatoire</span></p>
                  <p><span className="text-white font-mono">statut</span> / status <span className="text-gray-600 ml-1">optionnel</span></p>
                  <p><span className="text-white font-mono">note</span> / rating <span className="text-gray-600 ml-1">optionnel, 1-10</span></p>
                  <p><span className="text-white font-mono">heures</span> / hours / playtime <span className="text-gray-600 ml-1">optionnel</span></p>
                  <p className="text-gray-600 pt-1">Séparateur : <span className="font-mono text-gray-500">;</span> ou <span className="font-mono text-gray-500">,</span> — détecté automatiquement</p>
                </div>

                {/* Drop zone */}
                <label
                  className={`block border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all mb-4 ${
                    csvParsed
                      ? 'border-green-600/60 bg-green-900/10'
                      : 'border-slate-600 hover:border-green-600/60 hover:bg-green-900/5'
                  }`}
                >
                  <input
                    type="file"
                    accept=".csv,.txt"
                    className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) handleCsvFile(f); }}
                  />
                  {csvParsed ? (
                    <div>
                      <p className="text-green-400 font-bold text-sm">✓ {csvFileName}</p>
                      <p className="text-gray-400 text-xs mt-1">{csvParsed.length} jeu{csvParsed.length > 1 ? 'x' : ''} détecté{csvParsed.length > 1 ? 's' : ''}</p>
                      <p className="text-gray-600 text-xs mt-2">Clique pour changer de fichier</p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-3xl mb-2">📂</p>
                      <p className="text-sm text-gray-400">Glisse ton fichier ici ou <span className="text-green-400">clique pour parcourir</span></p>
                      <p className="text-xs text-gray-600 mt-1">.csv ou .txt</p>
                    </div>
                  )}
                </label>

                {/* Aperçu des 3 premiers jeux */}
                {csvParsed && csvParsed.length > 0 && (
                  <div className="mb-4 bg-slate-800/40 rounded-xl p-3">
                    <p className="text-[11px] text-gray-500 mb-2">Aperçu :</p>
                    <div className="space-y-1">
                      {csvParsed.slice(0, 3).map((g, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs">
                          <span className="text-gray-500 w-4 text-right">{i + 1}.</span>
                          <span className="text-white font-medium flex-1 truncate">{g.title}</span>
                          {g.status && <span className="text-gray-500 flex-shrink-0">{g.status}</span>}
                          {g.rating != null && <span className="text-yellow-400 flex-shrink-0">★{g.rating}</span>}
                          {g.playTime != null && <span className="text-blue-400 flex-shrink-0">{g.playTime}h</span>}
                        </div>
                      ))}
                      {csvParsed.length > 3 && (
                        <p className="text-[11px] text-gray-600 text-center pt-1">… et {csvParsed.length - 3} autre{csvParsed.length - 3 > 1 ? 's' : ''}</p>
                      )}
                    </div>
                  </div>
                )}

                {csvError && (
                  <div className="mb-4 text-sm text-red-400 bg-red-900/20 border border-red-800/40 rounded-xl px-4 py-3">
                    ⚠️ {csvError}
                  </div>
                )}

                <div className="flex gap-3">
                  <button
                    onClick={() => setCsvModal(false)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-700 text-sm text-gray-400 hover:text-white transition-colors"
                    disabled={csvLoading}
                  >
                    Annuler
                  </button>
                  <button
                    onClick={handleCsvImport}
                    disabled={csvLoading || !csvParsed?.length}
                    className="flex-1 py-2.5 rounded-xl bg-green-700 hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-bold text-white transition-colors flex items-center justify-center gap-2"
                  >
                    {csvLoading ? (
                      <><div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />Import en cours…</>
                    ) : '🚀 Importer'}
                  </button>
                </div>
                {csvLoading && (
                  <p className="mt-3 text-xs text-gray-500 text-center">Peut prendre quelques minutes selon la taille du fichier.</p>
                )}
              </>
            ) : (
              <div className="text-center">
                <div className="text-5xl mb-4">{csvResult.imported > 0 ? '🎉' : '😕'}</div>
                <h3 className="text-lg font-bold mb-4">
                  {csvResult.imported > 0
                    ? `${csvResult.imported} jeu${csvResult.imported > 1 ? 'x' : ''} importé${csvResult.imported > 1 ? 's' : ''} !`
                    : 'Aucun nouveau jeu importé'}
                </h3>
                <div className="grid grid-cols-3 gap-3 mb-6">
                  <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-3">
                    <p className="text-2xl font-black text-green-400">{csvResult.imported}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Importés</p>
                  </div>
                  <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-3">
                    <p className="text-2xl font-black text-yellow-400">{csvResult.skipped}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Déjà présents</p>
                  </div>
                  <div className="bg-slate-700/50 border border-slate-600/50 rounded-xl p-3">
                    <p className="text-2xl font-black text-gray-400">{csvResult.notFound}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Non trouvés</p>
                  </div>
                </div>
                <p className="text-xs text-gray-500 mb-5">{csvResult.total} jeu{csvResult.total > 1 ? 'x' : ''} dans le fichier</p>
                <button onClick={() => setCsvModal(false)}
                  className="w-full py-2.5 rounded-xl bg-green-700 hover:bg-green-600 text-sm font-bold text-white transition-colors">
                  Fermer
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Modal Import Steam ── */}
      {steamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-md p-6">
            {/* Header */}
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <svg className="w-5 h-5 text-blue-400" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.497 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z"/>
                </svg>
                <h2 className="text-lg font-bold">Importer depuis Steam</h2>
              </div>
              <button onClick={() => setSteamModal(false)} className="text-gray-500 hover:text-white transition-colors text-xl leading-none">✕</button>
            </div>

            {!steamResult ? (
              <>
                {/* Étapes */}
                <div className="space-y-3 mb-5">
                  {/* Étape 1 */}
                  <div className="flex gap-3 items-start bg-slate-800/50 rounded-xl p-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center">1</span>
                    <div className="text-sm">
                      <p className="text-white font-medium mb-0.5">Rends ton profil Steam public</p>
                      <p className="text-gray-400 text-xs">Dans Steam : <span className="text-gray-300">Profil → Modifier le profil → Confidentialité</span> → passe tout en <span className="text-green-400 font-medium">Public</span>.</p>
                      <a
                        href="https://store.steampowered.com/account/profile"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block mt-1.5 text-xs text-blue-400 hover:underline"
                      >
                        Ouvrir les paramètres Steam →
                      </a>
                    </div>
                  </div>

                  {/* Étape 2 */}
                  <div className="flex gap-3 items-start bg-slate-800/50 rounded-xl p-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center">2</span>
                    <div className="text-sm">
                      <p className="text-white font-medium mb-0.5">Copie l'URL de ton profil</p>
                      <p className="text-gray-400 text-xs">Va sur ton profil Steam, copie l'URL depuis la barre du navigateur.</p>
                      <div className="mt-2 space-y-1">
                        <p className="text-[11px] text-gray-500">Formats acceptés :</p>
                        <p className="text-[11px] font-mono bg-slate-900 rounded px-2 py-1 text-gray-300">steamcommunity.com/id/<span className="text-blue-400">monpseudo</span></p>
                        <p className="text-[11px] font-mono bg-slate-900 rounded px-2 py-1 text-gray-300">steamcommunity.com/profiles/<span className="text-blue-400">76561197960287930</span></p>
                      </div>
                      <a
                        href="https://steamcommunity.com/my/profile"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block mt-1.5 text-xs text-blue-400 hover:underline"
                      >
                        Ouvrir mon profil Steam →
                      </a>
                    </div>
                  </div>
                </div>

                {/* Input */}
                <input
                  type="text"
                  placeholder="Ex : steamcommunity.com/id/monpseudo"
                  value={steamInput}
                  onChange={(e) => setSteamInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !steamLoading && handleSteamImport()}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 text-sm mb-4 transition-colors"
                  disabled={steamLoading}
                  autoFocus
                />

                {steamError && (
                  <div className="mb-4 text-sm text-red-400 bg-red-900/20 border border-red-800/40 rounded-xl px-4 py-3">
                    ⚠️ {steamError}
                  </div>
                )}

                <div className="flex gap-3">
                  <button
                    onClick={() => setSteamModal(false)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-700 text-sm text-gray-400 hover:text-white transition-colors"
                    disabled={steamLoading}
                  >
                    Annuler
                  </button>
                  <button
                    onClick={handleSteamImport}
                    disabled={steamLoading || !steamInput.trim()}
                    className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-bold text-white transition-colors flex items-center justify-center gap-2"
                  >
                    {steamLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Import en cours…
                      </>
                    ) : (
                      '🚀 Importer'
                    )}
                  </button>
                </div>

                {steamLoading && (
                  <p className="mt-3 text-xs text-gray-500 text-center">
                    Peut prendre quelques minutes selon la taille de ta bibliothèque.
                  </p>
                )}
              </>
            ) : (
              /* Résultat */
              <div className="text-center">
                <div className="text-5xl mb-4">
                  {steamResult.imported > 0 ? '🎉' : '😕'}
                </div>
                <h3 className="text-lg font-bold mb-4">
                  {steamResult.imported > 0
                    ? `${steamResult.imported} jeu${steamResult.imported > 1 ? 'x' : ''} importé${steamResult.imported > 1 ? 's' : ''} !`
                    : 'Aucun nouveau jeu importé'}
                </h3>
                <div className="grid grid-cols-3 gap-3 mb-6">
                  <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-3">
                    <p className="text-2xl font-black text-green-400">{steamResult.imported}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Importés</p>
                  </div>
                  <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-3">
                    <p className="text-2xl font-black text-yellow-400">{steamResult.skipped}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Déjà présents</p>
                  </div>
                  <div className="bg-slate-700/50 border border-slate-600/50 rounded-xl p-3">
                    <p className="text-2xl font-black text-gray-400">{steamResult.notFound}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Non trouvés</p>
                  </div>
                </div>
                <p className="text-xs text-gray-500 mb-5">
                  {steamResult.total} jeu{steamResult.total > 1 ? 'x' : ''} trouvé{steamResult.total > 1 ? 's' : ''} dans ta bibliothèque Steam
                </p>
                <button
                  onClick={() => setSteamModal(false)}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold text-white transition-colors"
                >
                  Fermer
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
