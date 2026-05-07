// ─────────────────────────────────────────────────────────────────────────────
// Gamification — constantes partagées (XP + badges)
// ─────────────────────────────────────────────────────────────────────────────

/** XP requis par niveau (linéaire : chaque niveau coûte XP_PER_LEVEL). */
export const XP_PER_LEVEL = 500;
/** Niveau maximum atteignable. */
export const MAX_LEVEL = 50;

/** Calcule le niveau actuel depuis l'XP total. */
export function computeLevel(xp: number): number {
  return Math.min(MAX_LEVEL, Math.floor(xp / XP_PER_LEVEL) + 1);
}

/** XP dans le niveau actuel (0 … XP_PER_LEVEL - 1). */
export function xpInLevel(xp: number): number {
  const lvl = computeLevel(xp);
  if (lvl >= MAX_LEVEL) return XP_PER_LEVEL; // niveau max = barre pleine
  return xp % XP_PER_LEVEL;
}

// ─── Gains d'XP ──────────────────────────────────────────────────────────────
export const XP_REWARDS = {
  ADD_GAME:           20,   // Ajouter un jeu à la bibliothèque
  STATUS_PLAYING:     10,   // Passer en PLAYING
  STATUS_COMPLETED:   100,  // Terminer un jeu (COMPLETED)
  STATUS_FULL:        200,  // Full-complétion (FULL_COMPLETED)
  STATUS_DROPPED:     5,    // Abandonner (consolation)
  RATE_GAME:          25,   // Attribuer une note
  WRITE_NOTES:        15,   // Écrire des notes (≥ 30 chars)
  PROFILE_COMPLETE:   50,   // Avatar + bio renseignés (one-shot)
} as const;

// ─── Définitions des badges ───────────────────────────────────────────────────
export interface BadgeDef {
  id: string;
  label: string;
  icon: string;
  desc: string;
  isSecret?: boolean;
  /** Retourne true si le badge est mérité d'après les stats fournies. */
  condition: (s: BadgeStats) => boolean;
}

// ─── Easter eggs ──────────────────────────────────────────────────────────────
export interface EasterEggDef {
  /** Mot-clé tapé dans la recherche (normalisé lowercase trim) ou code interne */
  code: string;
  badgeId: string;
  label: string;
  icon: string;
  message: string;
  xp: number;
  /** Couleur de l'effet / border du toast */
  color: string;
}

export const EASTER_EGG_DEFS: EasterEggDef[] = [
  { code: 'konami',       badgeId: 'easter_konami',   label: '↑↑↓↓←→←→',       icon: '🕹️', message: 'Le code légendaire. Tu le connais par cœur.',                       xp: 50,  color: '#8b5cf6' },
  { code: '__konami__',   badgeId: 'easter_konami',   label: '↑↑↓↓←→←→',       icon: '🕹️', message: 'La séquence ultime saisie au clavier. Respect.',                   xp: 100, color: '#8b5cf6' },
  { code: 'bug',          badgeId: 'easter_bug',      label: 'B.U.G',           icon: '🐛', message: 'Bibliothèque Universelle du Gaming. Tu connais l\'identité secrète.', xp: 75, color: '#a855f7' },
  { code: '42',           badgeId: 'easter_42',       label: 'La Réponse',      icon: '🌌', message: 'La réponse à la grande question sur la vie, l\'univers et tout le reste.', xp: 42, color: '#6366f1' },
  { code: 'iddqd',        badgeId: 'easter_doom_god', label: 'God Mode',        icon: '☠️', message: 'Rip and tear. Until it is done.',                                  xp: 30,  color: '#ef4444' },
  { code: 'idkfa',        badgeId: 'easter_doom_ammo',label: 'Full Arsenal',    icon: '🔫', message: 'Toutes les armes. DOOM approuve.',                                 xp: 25,  color: '#f97316' },
  { code: 'noclip',       badgeId: 'easter_noclip',   label: 'No-Clip',         icon: '👻', message: 'Tu traverses les murs maintenant.',                                xp: 25,  color: '#06b6d4' },
  { code: 'matrix',       badgeId: 'easter_matrix',   label: 'Red Pill',        icon: '💊', message: 'Tu as choisi le terrier du lapin blanc.',                          xp: 35,  color: '#22c55e' },
  { code: 'hello world',  badgeId: 'easter_hello',    label: 'Hello World',     icon: '👋', message: 'Le premier programme de l\'histoire. Toujours pertinent.',          xp: 20,  color: '#14b8a6' },
  { code: 'sudo',         badgeId: 'easter_sudo',     label: 'sudo',            icon: '🔒', message: 'Permission denied. Mais on apprécie le style.',                   xp: 20,  color: '#64748b' },
  { code: 'zelda',        badgeId: 'easter_zelda',    label: 'It\'s Dangerous…', icon: '🗡️', message: '…to go alone! Take this. ❤️',                                      xp: 30,  color: '#eab308' },
  { code: 'creeper',      badgeId: 'easter_creeper',  label: 'Creeper?',        icon: '💚', message: 'Awww man…',                                                        xp: 25,  color: '#16a34a' },
  { code: 'portal',       badgeId: 'easter_portal',   label: 'Still Alive',     icon: '🔵', message: 'The cake is a lie.',                                               xp: 25,  color: '#3b82f6' },
  { code: 'skyrim',       badgeId: 'easter_skyrim',   label: 'Fus Ro Dah',      icon: '🐉', message: 'FUS… RO… DAH!',                                                    xp: 30,  color: '#94a3b8' },
  { code: 'gta',          badgeId: 'easter_gta',      label: 'Wanted ★★★★★',   icon: '🚗', message: 'La police est en route.',                                          xp: 25,  color: '#dc2626' },
  { code: 'gametracker',  badgeId: 'easter_meta',     label: 'Meta',            icon: '🤩', message: 'Tu as cherché B.U.G sur B.U.G. Très meta.',                       xp: 50,  color: '#7c3aed' },

  // ── Jeux cultes ───────────────────────────────────────────────────────────
  { code: 'mario',        badgeId: 'easter_mario',    label: "It's-a me !",     icon: '🍄', message: "It's-a me, Mario !",                                               xp: 30,  color: '#e11d48' },
  { code: 'sonic',        badgeId: 'easter_sonic',    label: 'Gotta go fast',   icon: '🦔', message: 'Gotta go fast. Les anneaux t\'attendent.',                          xp: 25,  color: '#1d4ed8' },
  { code: 'pokemon',      badgeId: 'easter_pokemon',  label: 'Attrape-les tous',icon: '⚡', message: 'Attrape-les tous ! Sauf Ronflex. Il dort.',                          xp: 30,  color: '#ca8a04' },
  { code: 'zelda',        badgeId: 'easter_zelda',    label: "It's Dangerous…", icon: '🗡️', message: '…to go alone! Take this. ❤️',                                       xp: 30,  color: '#eab308' },
  { code: 'tetris',       badgeId: 'easter_tetris',   label: 'Encore une ligne',icon: '🧱', message: 'Encore une ligne. Encore une. Encore une...',                      xp: 25,  color: '#7c3aed' },
  { code: 'pacman',       badgeId: 'easter_pacman',   label: 'Waka waka',       icon: '👾', message: 'Waka waka waka. Les fantômes approchent.',                          xp: 20,  color: '#facc15' },
  { code: 'doom',         badgeId: 'easter_doom',     label: 'Rip & Tear',      icon: '😈', message: 'UAC Industries ne saura rien.',                                    xp: 20,  color: '#b91c1c' },
  { code: 'half-life',    badgeId: 'easter_hl3',      label: 'HL3 confirmed ?', icon: '🔬', message: 'Half-Life 3 confirmed ? On y croit encore.',                       xp: 35,  color: '#f97316' },
  { code: 'diablo',       badgeId: 'easter_diablo',   label: 'Stay a while…',   icon: '😈', message: 'Stay a while and listen. — Deckard Cain',                          xp: 25,  color: '#dc2626' },
  { code: 'dark souls',   badgeId: 'easter_souls',    label: 'YOU DIED',        icon: '💀', message: 'YOU DIED. Mais tu recommences quand même.',                        xp: 30,  color: '#f8fafc' },
  { code: 'elden ring',   badgeId: 'easter_elden',    label: 'Tarnished',       icon: '🏛️', message: 'Un fragment, un fragment… tous les fragments.',                    xp: 35,  color: '#d4af37' },
  { code: 'witcher',      badgeId: 'easter_witcher',  label: 'Coin de Jaskier', icon: '⚔️', message: 'Jette une pièce à ton sorceleur !',                                xp: 25,  color: '#78716c' },
  { code: 'fallout',      badgeId: 'easter_fallout',  label: 'War never changes',icon:'☢️', message: 'La guerre. La guerre ne change jamais.',                           xp: 30,  color: '#84cc16' },
  { code: 'god of war',   badgeId: 'easter_gow',      label: 'BOY.',            icon: '⚡', message: 'BOY. — Kratos, 2018',                                             xp: 30,  color: '#b45309' },
  { code: 'bioshock',     badgeId: 'easter_bio',      label: 'Would you kindly',icon: '🌊', message: 'Would you kindly ? — Andrew Ryan t\'attend.',                      xp: 25,  color: '#0369a1' },
  { code: 'persona',      badgeId: 'easter_persona',  label: 'Thou art I…',     icon: '🃏', message: 'Thou art I… and I am thou.',                                       xp: 25,  color: '#1d4ed8' },
  { code: 'final fantasy',badgeId: 'easter_ff',       label: 'Aerith…',         icon: '🌺', message: 'Aerith… 😢 On ne t\'oubliera jamais.',                             xp: 30,  color: '#ec4899' },
  { code: 'undertale',    badgeId: 'easter_under',    label: 'DETERMINATION',   icon: '💛', message: 'DETERMINATION. Tu ne mourras pas ici.',                             xp: 30,  color: '#eab308' },
  { code: 'hollow knight',badgeId: 'easter_hollow',   label: 'Not yet.',        icon: '🦋', message: 'Not yet. — Hornet',                                               xp: 25,  color: '#8b5cf6' },
  { code: 'stardew',      badgeId: 'easter_stardew',  label: 'Pierre strikes',  icon: '🌾', message: 'Pierre t\'a encore envoyé des pierres. Évidemment.',               xp: 20,  color: '#22c55e' },
  { code: 'animal crossing',badgeId:'easter_acnh',    label: 'Nook Inc.',       icon: '🌿', message: 'Nook Inc. te remercie de ta visite. Paye ta dette.',                xp: 20,  color: '#86efac' },
  { code: 'overwatch',    badgeId: 'easter_ow',       label: 'Nous avons besoin',icon:'🎯', message: 'Overwatch ! Nous avons besoin de héros.',                           xp: 20,  color: '#f97316' },
  { code: 'among us',     badgeId: 'easter_sus',      label: 'Sus.',            icon: '🔴', message: 'Sus. Le vote est lancé.',                                          xp: 20,  color: '#ef4444' },
  { code: 'fortnite',     badgeId: 'easter_fortnite', label: 'Vu. Rien vu.',    icon: '🏗️', message: 'On fait semblant de ne pas avoir vu ça.',                          xp: 15,  color: '#7c3aed' },

  // ── Gaming culture ────────────────────────────────────────────────────────
  { code: 'backlog',      badgeId: 'easter_backlog',  label: '847 jeux. 3 finis',icon:'📚', message: '847 jeux achetés. 3 lancés. C\'est un style de vie.',              xp: 25,  color: '#6366f1' },
  { code: 'speedrun',     badgeId: 'easter_speed',    label: 'Any% WR',         icon: '⚡', message: 'Any% — le chrono tourne. On ne perd pas de temps.',                xp: 25,  color: '#eab308' },
  { code: 'rage quit',    badgeId: 'easter_rage',     label: 'Manette volante',  icon: '💢', message: 'Manette projetée à 3 mètres. Ça arrive aux meilleurs.',            xp: 20,  color: '#ef4444' },
  { code: 'gg',           badgeId: 'easter_gg',       label: 'GG WP',           icon: '🤝', message: 'GG WP — bien joué. Même en défaite.',                              xp: 15,  color: '#22c55e' },
  { code: 'dlc',          badgeId: 'easter_dlc',      label: 'Contenu additionnel',icon:'💸',message: 'Contenu additionnel vendu séparément. Bien sûr.',                  xp: 20,  color: '#f59e0b' },
  { code: 'coffee',       badgeId: 'easter_coffee',   label: 'Carburant du gamer',icon:'☕', message: 'Le vrai carburant des sessions nocturnes.',                        xp: 15,  color: '#92400e' },
  { code: 'noob',         badgeId: 'easter_noob',     label: 'On a tous été là', icon: '🐣', message: 'On a tous été noob un jour. L\'important c\'est de progresser.',   xp: 15,  color: '#6b7280' },
];

export interface BadgeStats {
  totalGames: number;
  completedCount: number;
  fullCompletedCount: number;
  ratedCount: number;
  totalPlayTime: number;   // minutes
  droppedCount: number;
  favoritesCount: number;
  hasAvatar: boolean;
  hasBio: boolean;
  hasLocation: boolean;
  hasAccentColor: boolean;
  level: number;
}

export const BADGE_DEFS: BadgeDef[] = [
  // ── Bibliothèque ────────────────────────────────────────────────────────────
  { id: 'first_game',     label: 'Premier pas',       icon: '🎮',
    desc: 'Ajouter un 1er jeu à la bibliothèque',
    condition: (s) => s.totalGames >= 1 },

  { id: 'library_10',    label: 'Bibliothécaire',     icon: '📚',
    desc: 'Avoir 10 jeux dans la bibliothèque',
    condition: (s) => s.totalGames >= 10 },

  { id: 'library_50',    label: 'Collectionneur',     icon: '🗂️',
    desc: 'Avoir 50 jeux dans la bibliothèque',
    condition: (s) => s.totalGames >= 50 },

  { id: 'library_100',   label: 'Archiviste',         icon: '🏛️',
    desc: 'Avoir 100 jeux dans la bibliothèque',
    condition: (s) => s.totalGames >= 100 },

  // ── Complétion ──────────────────────────────────────────────────────────────
  { id: 'completer_1',   label: 'Au bout du bout',    icon: '✅',
    desc: 'Terminer un 1er jeu',
    condition: (s) => s.completedCount >= 1 },

  { id: 'completer_10',  label: 'Vétéran',            icon: '🎖️',
    desc: 'Terminer 10 jeux',
    condition: (s) => s.completedCount >= 10 },

  { id: 'completer_25',  label: 'Élite',              icon: '🏅',
    desc: 'Terminer 25 jeux',
    condition: (s) => s.completedCount >= 25 },

  { id: 'plat_1',        label: 'Platinophile',       icon: '💎',
    desc: 'Obtenir un premier FULL COMPLETED',
    condition: (s) => s.fullCompletedCount >= 1 },

  { id: 'plat_5',        label: 'Perfectionniste',    icon: '🌟',
    desc: '5 FULL COMPLETED',
    condition: (s) => s.fullCompletedCount >= 5 },

  // ── Temps de jeu ────────────────────────────────────────────────────────────
  { id: 'time_24h',      label: 'Une nuit blanche',   icon: '🌙',
    desc: 'Atteindre 24h de jeu total',
    condition: (s) => s.totalPlayTime >= 1440 },

  { id: 'time_100h',     label: 'Marathonien',        icon: '⏱️',
    desc: 'Atteindre 100h de jeu total',
    condition: (s) => s.totalPlayTime >= 6000 },

  { id: 'time_500h',     label: 'No-life',            icon: '🔥',
    desc: 'Atteindre 500h de jeu total',
    condition: (s) => s.totalPlayTime >= 30000 },

  // ── Notes & avis ────────────────────────────────────────────────────────────
  { id: 'critic_1',      label: 'Avis donné',         icon: '⭐',
    desc: 'Noter un 1er jeu',
    condition: (s) => s.ratedCount >= 1 },

  { id: 'critic_10',     label: 'Critique avisé',     icon: '🖊️',
    desc: 'Noter 10 jeux',
    condition: (s) => s.ratedCount >= 10 },

  { id: 'critic_50',     label: 'Rédacteur en chef',  icon: '📰',
    desc: 'Noter 50 jeux',
    condition: (s) => s.ratedCount >= 50 },

  // ── Abandon ─────────────────────────────────────────────────────────────────
  { id: 'dropper_5',     label: 'Inachevé',           icon: '🚪',
    desc: 'Abandonner 5 jeux (ça arrive)',
    condition: (s) => s.droppedCount >= 5 },

  // ── Favoris ─────────────────────────────────────────────────────────────────
  { id: 'fav_10',        label: 'Coup de cœur',       icon: '❤️',
    desc: '10 jeux marqués favoris',
    condition: (s) => s.favoritesCount >= 10 },

  // ── Profil ──────────────────────────────────────────────────────────────────
  { id: 'profile_avatar',  label: 'Visage',           icon: '🧑',
    desc: 'Définir un avatar',
    condition: (s) => s.hasAvatar },

  { id: 'profile_bio',     label: 'Biographe',        icon: '✍️',
    desc: 'Rédiger sa bio',
    condition: (s) => s.hasBio },

  { id: 'profile_full',    label: 'Mon identité',     icon: '🪪',
    desc: 'Avatar, bio, localisation et couleur définis',
    condition: (s) => s.hasAvatar && s.hasBio && s.hasLocation && s.hasAccentColor },

  // ── Niveaux ─────────────────────────────────────────────────────────────────
  { id: 'level_5',        label: 'Joueur confirmé',   icon: '🆙',
    desc: 'Atteindre le niveau 5',
    condition: (s) => s.level >= 5 },

  { id: 'level_10',       label: 'Expérimenté',       icon: '💪',
    desc: 'Atteindre le niveau 10',
    condition: (s) => s.level >= 10 },

  { id: 'level_25',       label: 'Légende',           icon: '👑',
    desc: 'Atteindre le niveau 25',
    condition: (s) => s.level >= 25 },

  // ── Easter eggs secrets ─────────────────────────────────────────────────────
  { id: 'easter_konami',    label: '↑↑↓↓←→←→',        icon: '🕹️', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_bug',       label: 'B.U.G',            icon: '🐛', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_42',        label: 'La Réponse',       icon: '🌌', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_doom_god',  label: 'God Mode',         icon: '☠️', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_doom_ammo', label: 'Full Arsenal',     icon: '🔫', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_noclip',    label: 'No-Clip',          icon: '👻', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_matrix',    label: 'Red Pill',         icon: '💊', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_hello',     label: 'Hello World',      icon: '👋', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_sudo',      label: 'sudo',             icon: '🔒', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_zelda',     label: 'It\'s Dangerous…', icon: '🗡️', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_creeper',   label: 'Creeper?',         icon: '💚', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_portal',    label: 'Still Alive',      icon: '🔵', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_skyrim',    label: 'Fus Ro Dah',       icon: '🐉', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_gta',       label: 'Wanted ★★★★★',   icon: '🚗', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_meta',      label: 'Meta',              icon: '🤩', isSecret: true, desc: '???', condition: () => false },

  // ── Jeux cultes ─────────────────────────────────────────────────────────
  { id: 'easter_mario',    label: "It's-a me !",       icon: '🍄', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_sonic',    label: 'Gotta go fast',     icon: '🦔', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_pokemon',  label: 'Attrape-les tous',  icon: '⚡', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_tetris',   label: 'Encore une ligne',  icon: '🧱', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_pacman',   label: 'Waka waka',         icon: '👾', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_doom',     label: 'Rip & Tear',        icon: '😈', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_hl3',      label: 'HL3 confirmed ?',   icon: '🔬', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_diablo',   label: 'Stay a while…',     icon: '😈', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_souls',    label: 'YOU DIED',           icon: '💀', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_elden',    label: 'Tarnished',          icon: '🏛️', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_witcher',  label: 'Coin de Jaskier',   icon: '⚔️', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_fallout',  label: 'War never changes', icon: '☢️', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_gow',      label: 'BOY.',               icon: '⚡', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_bio',      label: 'Would you kindly',  icon: '🌊', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_persona',  label: 'Thou art I…',       icon: '🃏', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_ff',       label: 'Aerith…',            icon: '🌺', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_under',    label: 'DETERMINATION',      icon: '💛', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_hollow',   label: 'Not yet.',           icon: '🦋', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_stardew',  label: 'Pierre strikes',     icon: '🌾', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_acnh',     label: 'Nook Inc.',          icon: '🌿', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_ow',       label: 'Nous avons besoin',  icon: '🎯', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_sus',      label: 'Sus.',               icon: '🔴', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_fortnite', label: 'Vu. Rien vu.',       icon: '🏗️', isSecret: true, desc: '???', condition: () => false },

  // ── Gaming culture ───────────────────────────────────────────────────────
  { id: 'easter_backlog',  label: '847 jeux. 3 finis',  icon: '📚', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_speed',    label: 'Any% WR',             icon: '⚡', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_rage',     label: 'Manette volante',     icon: '💢', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_gg',       label: 'GG WP',               icon: '🤝', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_dlc',      label: 'Contenu additionnel', icon: '💸', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_coffee',   label: 'Carburant du gamer',  icon: '☕', isSecret: true, desc: '???', condition: () => false },
  { id: 'easter_noob',     label: 'On a tous été là',    icon: '🐣', isSecret: true, desc: '???', condition: () => false },
];
