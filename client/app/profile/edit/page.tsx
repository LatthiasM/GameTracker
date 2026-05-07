'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { usersApi, libraryApi, getUser } from '@/lib/api';

// ─── Types ───────────────────────────────────────────────────────────────────

interface PinnedGame {
  id: number;
  title: string;
  coverUrl: string | null;
  platform: string | null;
}

interface ProfileData {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string | null;
  accentColor: string | null;
  location: string | null;
  birthYear: number | null;
  isPublic: boolean;
  pinnedGames: PinnedGame[];
}

interface LibraryEntry {
  id: string;
  status: string;
  game: { id: number; title: string; coverUrl: string | null };
}

// Statuts mis en avant par défaut dans le sélecteur d'épinglage
// (= jeux significatifs pour l'utilisateur, ordonnés par "pertinence")
const RELEVANT_STATUS_ORDER: Record<string, number> = {
  FULL_COMPLETED: 0,  // platinés en premier
  COMPLETED:      1,  // terminés
  PLAYING:        2,  // en cours
  BACKLOG:        3,
  WISHLIST:       4,
  DROPPED:        5,
};
const DEFAULT_PINNABLE_STATUSES = new Set(['FULL_COMPLETED', 'COMPLETED', 'PLAYING']);

const STATUS_BADGE: Record<string, { label: string; color: string }> = {
  FULL_COMPLETED: { label: '🏆 Platine',  color: 'bg-yellow-500' },
  COMPLETED:      { label: '✅ Terminé',  color: 'bg-green-600'  },
  PLAYING:        { label: '🎮 En cours', color: 'bg-blue-600'   },
  BACKLOG:        { label: '📦 Backlog',  color: 'bg-slate-500'  },
  WISHLIST:       { label: '🔖 Wishlist', color: 'bg-purple-600' },
  DROPPED:        { label: '❌ Abandon',  color: 'bg-red-600'    },
};

// Palette d'accents préconfigurée — option simple, l'input color permet du custom
const ACCENT_PRESETS = [
  '#7c3aed', '#06b6d4', '#10b981', '#f59e0b', '#ef4444',
  '#ec4899', '#3b82f6', '#84cc16', '#f43f5e', '#a855f7',
];

const MAX_PINNED = 10;
const MAX_AVATAR_BYTES  = 1_500_000; // ~1.5 Mo après base64
const MAX_BANNER_BYTES  = 2_500_000; // ~2.5 Mo après base64

/** Convertit un File en data-URL base64. Rejette si trop volumineux. */
function fileToDataUrl(file: File, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > maxBytes) {
      reject(new Error(`Image trop lourde (max ${Math.round(maxBytes / 1_000_000)} Mo)`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Erreur de lecture du fichier'));
    reader.readAsDataURL(file);
  });
}

function coverSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  const fixed = url.startsWith('//') ? 'https:' + url : url;
  return fixed.replace('t_thumb', 't_cover_big');
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function EditProfilePage() {
  const router = useRouter();
  const currentUser = getUser();

  const [loading, setLoading]   = useState(true);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [success, setSuccess]   = useState(false);

  // ── Champs de form (état contrôlé) ──
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio]                 = useState('');
  const [accentColor, setAccentColor] = useState('#7c3aed');
  const [location, setLocation]       = useState('');
  const [birthYear, setBirthYear]     = useState<number | ''>('');
  const [isPublic, setIsPublic]       = useState(true);
  const [avatarUrl, setAvatarUrl]     = useState<string | null>(null);
  const [bannerUrl, setBannerUrl]     = useState<string | null>(null);
  const [pinnedIds, setPinnedIds]     = useState<number[]>([]);

  // ── Contacts sociaux ──
  const [discordTag,    setDiscordTag]    = useState('');
  const [twitterUrl,    setTwitterUrl]    = useState('');
  const [twitchUrl,     setTwitchUrl]     = useState('');
  const [steamUrl,      setSteamUrl]      = useState('');
  const [psnId,         setPsnId]         = useState('');
  const [xboxGamertag,  setXboxGamertag]  = useState('');

  // ── Bibliothèque pour le sélecteur de jeux à épingler ──
  const [library, setLibrary]   = useState<LibraryEntry[]>([]);
  const [libQuery, setLibQuery] = useState('');
  const [showAllStatuses, setShowAllStatuses] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  // ── Hydratation initiale ──
  useEffect(() => {
    if (!currentUser) { router.push('/login'); return; }
    Promise.all([usersApi.getProfile(), libraryApi.getMyLibrary()])
      .then(([p, libResp]: [ProfileData & { pinnedGames: PinnedGame[] }, { entries: LibraryEntry[] }]) => {
        setDisplayName(p.displayName || '');
        setBio(p.bio || '');
        setAccentColor(p.accentColor || '#7c3aed');
        setLocation(p.location || '');
        setBirthYear(p.birthYear ?? '');
        setIsPublic(p.isPublic);
        setAvatarUrl(p.avatarUrl);
        setBannerUrl(p.bannerUrl);
        setPinnedIds(p.pinnedGames.map((g) => g.id));
        // Contacts sociaux
        setDiscordTag((p as any).discordTag   || '');
        setTwitterUrl((p as any).twitterUrl   || '');
        setTwitchUrl((p as any).twitchUrl     || '');
        setSteamUrl((p as any).steamUrl       || '');
        setPsnId((p as any).psnId             || '');
        setXboxGamertag((p as any).xboxGamertag || '');
        // /library/me renvoie { entries, stats } — on extrait entries (fallback [] par sécurité)
        setLibrary(Array.isArray(libResp?.entries) ? libResp.entries : []);
      })
      .catch(() => router.push('/login'))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line

  // ── Upload helpers ──
  const onAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    setError(null);
    try { setAvatarUrl(await fileToDataUrl(f, MAX_AVATAR_BYTES)); }
    catch (err: any) { setError(err.message); }
  };

  const onBannerChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return;
    setError(null);
    try { setBannerUrl(await fileToDataUrl(f, MAX_BANNER_BYTES)); }
    catch (err: any) { setError(err.message); }
  };

  // ── Pin/unpin ──
  const togglePin = (gameId: number) => {
    setPinnedIds((prev) => {
      if (prev.includes(gameId)) return prev.filter((id) => id !== gameId);
      if (prev.length >= MAX_PINNED) {
        setError(`Ton Top ${MAX_PINNED} est complet — retire un jeu pour en ajouter un autre`);
        return prev;
      }
      setError(null);
      return [...prev, gameId];
    });
  };

  // Drag-to-reorder simple : flèches haut/bas
  const movePin = (idx: number, dir: -1 | 1) => {
    setPinnedIds((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  // ── Soumission ──
  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true); setError(null); setSuccess(false);
    try {
      const payload: Record<string, any> = {
        displayName: displayName.trim() || null,
        bio: bio.trim() || null,
        accentColor: accentColor || null,
        location: location.trim() || null,
        birthYear: birthYear === '' ? null : Number(birthYear),
        isPublic,
        avatarUrl,
        bannerUrl,
        pinnedGameIds: pinnedIds,
        // Contacts sociaux
        discordTag:    discordTag.trim()   || null,
        twitterUrl:    twitterUrl.trim()   || null,
        twitchUrl:     twitchUrl.trim()    || null,
        steamUrl:      steamUrl.trim()     || null,
        psnId:         psnId.trim()        || null,
        xboxGamertag:  xboxGamertag.trim() || null,
      };
      // On supprime les undefined explicites (la DB conserve la valeur si non envoyée)
      Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);

      await usersApi.updateProfile(payload);
      setSuccess(true);
      setTimeout(() => router.push('/profile'), 800);
    } catch (err: any) {
      setError(err?.message || 'Échec de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  // ── UI ──
  if (loading) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <p className="text-5xl animate-pulse">⚙️</p>
    </div>
  );

  // Filtre bibliothèque pour le sélecteur :
  // 1. Par défaut : seulement les jeux "significatifs" (terminé / en cours / platine)
  //    — ceux qu'on veut typiquement épingler.
  // 2. Toggle "tout voir" pour inclure backlog/wishlist/dropped.
  // 3. Recherche texte filtre dans tous les cas (search override).
  // 4. Tri par pertinence (FULL_COMPLETED → COMPLETED → PLAYING → ...).
  const filteredLib = (() => {
    const q = libQuery.trim().toLowerCase();
    const base = q
      ? library.filter((e) => e.game.title.toLowerCase().includes(q))
      : showAllStatuses
        ? library
        : library.filter((e) => DEFAULT_PINNABLE_STATUSES.has(e.status));
    return [...base].sort((a, b) => {
      const sa = RELEVANT_STATUS_ORDER[a.status] ?? 99;
      const sb = RELEVANT_STATUS_ORDER[b.status] ?? 99;
      if (sa !== sb) return sa - sb;
      return a.game.title.localeCompare(b.game.title);
    });
  })();
  const relevantCount = library.filter((e) => DEFAULT_PINNABLE_STATUSES.has(e.status)).length;

  // Map id → entry pour reconstruire la liste épinglée dans l'ordre
  const libById = new Map(library.map((e) => [e.game.id, e]));
  const pinnedEntries = pinnedIds.map((id) => libById.get(id)).filter(Boolean) as LibraryEntry[];

  return (
    <div className="min-h-screen bg-slate-900 text-white">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold">Personnaliser mon profil</h1>
            <p className="text-sm text-gray-400 mt-1">Apparence, infos publiques et jeux épinglés</p>
          </div>
          <Link href="/profile" className="text-sm text-gray-400 hover:text-white transition-colors">← Retour</Link>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/40 text-red-300 px-4 py-2.5 rounded-lg text-sm mb-4">
            ⚠️ {error}
          </div>
        )}
        {success && (
          <div className="bg-green-500/10 border border-green-500/40 text-green-300 px-4 py-2.5 rounded-lg text-sm mb-4">
            ✓ Profil sauvegardé — redirection…
          </div>
        )}

        <form onSubmit={onSubmit} className="space-y-6">

          {/* ── Avatar + Bannière (preview) ────────────────────────────────── */}
          <section className="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden">
            {/* Bannière preview */}
            <div className="h-32 sm:h-40 relative"
              style={bannerUrl
                ? { backgroundImage: `url(${bannerUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                : { background: `linear-gradient(135deg, ${accentColor}99, #0f172a 70%)` }}>
              <button type="button" onClick={() => bannerInputRef.current?.click()}
                className="absolute top-3 right-3 bg-black/60 hover:bg-black/80 backdrop-blur text-white text-xs px-3 py-1.5 rounded-lg font-medium transition-colors">
                📷 Changer la bannière
              </button>
              {bannerUrl && (
                <button type="button" onClick={() => setBannerUrl(null)}
                  className="absolute top-3 right-44 bg-red-600/80 hover:bg-red-600 text-white text-xs px-3 py-1.5 rounded-lg transition-colors">
                  ✕ Retirer
                </button>
              )}
              <input ref={bannerInputRef} type="file" accept="image/*" hidden onChange={onBannerChange} />
            </div>

            {/* Avatar preview */}
            <div className="px-5 pb-5 -mt-12 flex items-end gap-4 flex-wrap">
              <div className="relative">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="avatar"
                    className="w-24 h-24 rounded-full object-cover ring-4 ring-slate-800 shadow-xl" />
                ) : (
                  <div className="w-24 h-24 rounded-full ring-4 ring-slate-800 flex items-center justify-center text-3xl font-bold shadow-xl"
                    style={{ background: `linear-gradient(135deg, ${accentColor}, #1e293b)` }}>
                    {(displayName || currentUser?.username || '?')[0].toUpperCase()}
                  </div>
                )}
                <button type="button" onClick={() => avatarInputRef.current?.click()}
                  className="absolute bottom-0 right-0 bg-slate-700 hover:bg-slate-600 text-white text-xs w-7 h-7 rounded-full flex items-center justify-center transition-colors ring-2 ring-slate-800">
                  📷
                </button>
                <input ref={avatarInputRef} type="file" accept="image/*" hidden onChange={onAvatarChange} />
              </div>
              {avatarUrl && (
                <button type="button" onClick={() => setAvatarUrl(null)}
                  className="text-xs text-red-400 hover:text-red-300 underline">Retirer l'avatar</button>
              )}
              <p className="text-xs text-gray-500">Formats : PNG, JPG, WebP — Avatar max 1.5 Mo, bannière max 2.5 Mo</p>
            </div>
          </section>

          {/* ── Identité ───────────────────────────────────────────────────── */}
          <section className="bg-slate-800 border border-slate-700 rounded-xl p-5 space-y-4">
            <h2 className="font-bold flex items-center gap-2"><span>🪪</span> Identité</h2>

            <div>
              <label className="block text-xs text-gray-400 mb-1.5 font-medium">Nom affiché</label>
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40}
                placeholder={currentUser?.username || 'Comment veux-tu être affiché ?'}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500" />
              <p className="text-[10px] text-gray-500 mt-1">Si vide, ton @username sera utilisé</p>
            </div>

            <div>
              <label className="block text-xs text-gray-400 mb-1.5 font-medium">
                Bio <span className="text-gray-600">— {bio.length}/280</span>
              </label>
              <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} rows={3}
                placeholder="Décris-toi, tes jeux préférés, ce que tu cherches…"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500 resize-none" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-gray-400 mb-1.5 font-medium">Localisation</label>
                <input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80}
                  placeholder="Ex : Paris, France"
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1.5 font-medium">Année de naissance</label>
                <input type="number" value={birthYear} onChange={(e) => setBirthYear(e.target.value === '' ? '' : Number(e.target.value))}
                  min={1900} max={new Date().getFullYear()} placeholder="Ex : 1995"
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500" />
              </div>
            </div>
          </section>

          {/* ── Apparence ──────────────────────────────────────────────────── */}
          <section className="bg-slate-800 border border-slate-700 rounded-xl p-5 space-y-4">
            <h2 className="font-bold flex items-center gap-2"><span>🎨</span> Couleur d'accent</h2>
            <p className="text-xs text-gray-500">Utilisée pour ton avatar, les boutons et la bannière de fallback.</p>

            <div className="flex flex-wrap gap-2">
              {ACCENT_PRESETS.map((c) => (
                <button key={c} type="button" onClick={() => setAccentColor(c)}
                  className={`w-9 h-9 rounded-full transition-all ${accentColor === c ? 'ring-2 ring-white scale-110' : 'hover:scale-105'}`}
                  style={{ background: c }} aria-label={c} />
              ))}
              <label className="w-9 h-9 rounded-full bg-slate-700 border-2 border-dashed border-slate-500 flex items-center justify-center cursor-pointer hover:bg-slate-600 transition-colors text-xs">
                +
                <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)}
                  className="absolute opacity-0 w-9 h-9 cursor-pointer" />
              </label>
              <span className="text-xs text-gray-400 ml-2 self-center font-mono">{accentColor}</span>
            </div>
          </section>

          {/* ── Contacts & Réseaux sociaux ──────────────────────────────────── */}
          <section className="bg-slate-800 border border-slate-700 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="font-bold flex items-center gap-2">🔗 Contacts & Réseaux</h2>
              <p className="text-xs text-gray-500 mt-0.5">Ces informations sont affichées publiquement sur ton profil. Laisse vide pour masquer.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: '💬 Discord',    value: discordTag,   set: setDiscordTag,   placeholder: 'pseudo ou pseudo#1234', max: 100 },
                { label: '𝕏 Twitter/X',  value: twitterUrl,   set: setTwitterUrl,   placeholder: 'monpseudo (sans @)',    max: 100 },
                { label: '🎮 Twitch',     value: twitchUrl,    set: setTwitchUrl,    placeholder: 'monpseudo',             max: 100 },
                { label: '🖥️ Steam',      value: steamUrl,     set: setSteamUrl,     placeholder: 'SteamID ou profil URL', max: 100 },
                { label: '🎮 PSN',        value: psnId,        set: setPsnId,        placeholder: 'PSN ID',                max: 50  },
                { label: '🟢 Xbox',       value: xboxGamertag, set: setXboxGamertag, placeholder: 'Gamertag',              max: 50  },
              ].map(({ label, value, set, placeholder, max }) => (
                <div key={label}>
                  <label className="block text-xs font-semibold text-gray-400 mb-1">{label}</label>
                  <input
                    type="text"
                    value={value}
                    onChange={(e) => set(e.target.value)}
                    placeholder={placeholder}
                    maxLength={max}
                    className="w-full bg-slate-700 border border-slate-600 rounded-xl px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-violet-500 transition-colors"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* ── Confidentialité ────────────────────────────────────────────── */}
          <section className="bg-slate-800 border border-slate-700 rounded-xl p-5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-violet-500" />
              <div>
                <p className="font-bold text-sm flex items-center gap-2">
                  <span>{isPublic ? '🌐' : '🔒'}</span> Profil {isPublic ? 'public' : 'privé'}
                </p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {isPublic
                    ? 'Tout le monde peut voir ton profil et ta bibliothèque sur /u/' + currentUser?.username
                    : 'Seul toi peux voir ton profil et ta bibliothèque'}
                </p>
              </div>
            </label>
          </section>

          {/* ── Top 10 personnel ────────────────────────────────────────────── */}
          <section className="bg-slate-800 border border-slate-700 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h2 className="font-bold flex items-center gap-2">
                <span style={{ color: accentColor }}>🏅</span> Mon Top {MAX_PINNED}
                <span className="text-xs font-normal text-gray-500">{pinnedIds.length}/{MAX_PINNED}</span>
              </h2>
            </div>
            <p className="text-xs text-gray-500">
              Classe tes <strong>{MAX_PINNED} jeux préférés</strong> par ordre de préférence. L'ordre est conservé : la position 1 = ton GOAT, position {MAX_PINNED} = ton 10<sup>e</sup>.
            </p>

            {/* Liste actuelle du Top 10 (avec rang visible + réorganisation) */}
            {pinnedEntries.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {pinnedEntries.map((e, idx) => (
                  <div key={e.game.id} className="bg-slate-900/60 border border-slate-700 rounded-lg p-2 flex flex-col items-center text-center relative">
                    {/* Badge rang grand format */}
                    <div className="absolute -top-2 -left-2 w-8 h-8 rounded-full flex items-center justify-center text-sm font-extrabold text-white shadow-lg z-10"
                      style={{ background: accentColor, boxShadow: `0 0 12px ${accentColor}66` }}>
                      #{idx + 1}
                    </div>
                    <div className="w-full aspect-[3/4] rounded-md overflow-hidden bg-slate-800 mb-2">
                      {coverSrc(e.game.coverUrl)
                        ? <img src={coverSrc(e.game.coverUrl)!} alt={e.game.title} className="w-full h-full object-cover" />
                        : <div className="w-full h-full flex items-center justify-center text-xl">👾</div>}
                    </div>
                    <p className="text-[10px] line-clamp-2 mb-2 text-gray-300">{e.game.title}</p>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => movePin(idx, -1)} disabled={idx === 0}
                        title="Monter dans le classement"
                        className="text-xs bg-slate-700 hover:bg-slate-600 disabled:opacity-30 rounded px-1.5 py-0.5">↑</button>
                      <button type="button" onClick={() => movePin(idx, 1)} disabled={idx === pinnedEntries.length - 1}
                        title="Descendre dans le classement"
                        className="text-xs bg-slate-700 hover:bg-slate-600 disabled:opacity-30 rounded px-1.5 py-0.5">↓</button>
                      <button type="button" onClick={() => togglePin(e.game.id)}
                        title="Retirer du Top"
                        className="text-xs bg-red-600/80 hover:bg-red-600 text-white rounded px-1.5 py-0.5">✕</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Sélecteur depuis la bibliothèque */}
            <div className="border-t border-slate-700 pt-4">
              {/* Recherche + toggle "tout voir" */}
              <div className="flex gap-2 mb-3 flex-wrap">
                <input value={libQuery} onChange={(e) => setLibQuery(e.target.value)} placeholder="Chercher dans ta bibliothèque…"
                  className="flex-1 min-w-[200px] bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-violet-500" />
                <button type="button" onClick={() => setShowAllStatuses((v) => !v)}
                  className={`text-xs font-medium px-3 py-2 rounded-lg border transition-colors whitespace-nowrap ${
                    showAllStatuses
                      ? 'bg-violet-600/20 border-violet-500/50 text-violet-200'
                      : 'bg-slate-700 border-slate-600 text-gray-300 hover:bg-slate-600'
                  }`}>
                  {showAllStatuses ? '✓ Tous les statuts' : '🎯 Pertinents seulement'}
                </button>
              </div>

              {/* Légende contextuelle */}
              <p className="text-[11px] text-gray-500 mb-3">
                {libQuery.trim()
                  ? `Recherche : ${filteredLib.length} résultat${filteredLib.length > 1 ? 's' : ''}`
                  : showAllStatuses
                    ? `Toute ta bibliothèque (${library.length} jeux)`
                    : `${relevantCount} jeux terminés / en cours / platinés — clique sur "Tous les statuts" pour voir backlog & wishlist`}
              </p>

              {library.length === 0 ? (
                <p className="text-xs text-gray-500 italic text-center py-4">
                  Ajoute des jeux à ta bibliothèque pour pouvoir les épingler.
                </p>
              ) : filteredLib.length === 0 ? (
                <p className="text-xs text-gray-500 italic text-center py-4">
                  Aucun jeu correspondant. {!showAllStatuses && 'Bascule sur "Tous les statuts" pour élargir la recherche.'}
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2 max-h-[28rem] overflow-y-auto pr-1">
                  {filteredLib.map((e) => {
                    const pinIndex = pinnedIds.indexOf(e.game.id);
                    const isPinned = pinIndex >= 0;
                    const badge = STATUS_BADGE[e.status];
                    return (
                      <button key={e.game.id} type="button" onClick={() => togglePin(e.game.id)}
                        className={`relative bg-slate-900/60 border rounded-lg overflow-hidden transition-all hover:-translate-y-0.5 text-left ${
                          isPinned ? 'border-violet-500 ring-1 ring-violet-500/50' : 'border-slate-700 hover:border-violet-400/50'
                        }`}>
                        <div className="aspect-[3/4] bg-slate-800 relative">
                          {coverSrc(e.game.coverUrl)
                            ? <img src={coverSrc(e.game.coverUrl)!} alt={e.game.title} className="w-full h-full object-cover" />
                            : <div className="w-full h-full flex items-center justify-center text-xl">👾</div>}
                          {/* Badge statut en bas à gauche de la cover */}
                          {badge && (
                            <span className={`absolute bottom-1 left-1 ${badge.color} text-white text-[9px] font-bold px-1.5 py-0.5 rounded-md leading-none`}>
                              {badge.label}
                            </span>
                          )}
                        </div>
                        {/* Si épinglé : on affiche son rang dans le Top, sinon rien */}
                        {isPinned && (
                          <div className="absolute top-1 right-1 rounded-full w-6 h-6 flex items-center justify-center text-[11px] font-extrabold text-white shadow-md"
                            style={{ background: accentColor }}>
                            #{pinIndex + 1}
                          </div>
                        )}
                        <p className="text-[10px] text-gray-300 px-1.5 py-1 line-clamp-2">{e.game.title}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* ── Submit ─────────────────────────────────────────────────────── */}
          <div className="flex gap-3 sticky bottom-0 bg-slate-900/95 backdrop-blur py-3 -mx-4 px-4 border-t border-slate-700">
            <button type="submit" disabled={saving}
              className="flex-1 sm:flex-none text-white font-bold px-6 py-2.5 rounded-xl text-sm transition-all hover:brightness-110 disabled:opacity-50"
              style={{ background: accentColor, boxShadow: `0 0 16px ${accentColor}66` }}>
              {saving ? 'Sauvegarde…' : '💾 Sauvegarder'}
            </button>
            <Link href="/profile"
              className="bg-slate-700 hover:bg-slate-600 text-gray-200 font-medium px-5 py-2.5 rounded-xl text-sm transition-colors">
              Annuler
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
