const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

// ─── Auth helpers ────────────────────────────────────────────────────────────

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('token');
}

export function getUser(): { id: string; email: string; username: string } | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem('user');
  return raw ? JSON.parse(raw) : null;
}

export function saveAuth(token: string, user: object) {
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
}

// ─── Fetch helper (injecte le token automatiquement) ─────────────────────────

async function apiFetch(path: string, options: RequestInit = {}) {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (res.status === 401) {
    clearAuth();
    if (typeof window !== 'undefined') window.location.href = '/login';
    throw new Error('Session expirée');
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erreur serveur' }));
    throw new Error(err.message || `Erreur ${res.status}`);
  }
  return res.json();
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export const authApi = {
  register: (email: string, username: string, password: string) =>
    apiFetch('/auth/register', { method: 'POST', body: JSON.stringify({ email, username, password }) }),

  login: (email: string, password: string) =>
    apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
};

// ─── Games ────────────────────────────────────────────────────────────────────

export const gamesApi = {
  getHomeData: () => apiFetch('/games/home'),

  search: (query: string, platformIds?: number[]) => {
    const parts: string[] = [];
    if (query) parts.push(`query=${encodeURIComponent(query)}`);
    if (platformIds?.length) parts.push(`platforms=${platformIds.join(',')}`);
    return apiFetch(`/games/search${parts.length ? `?${parts.join('&')}` : ''}`);
  },

  getById: (id: number) => apiFetch(`/games/${id}`),

  /** Autocomplete — top 6 résultats rapides (pas de filtres lourds) */
  suggest: (query: string): Promise<{ id: number; name: string; coverUrl: string | null; releaseYear: number | null }[]> =>
    apiFetch(`/games/suggest?query=${encodeURIComponent(query)}`),

  addToCollection: (game: object, status?: string) =>
    apiFetch('/games/add', { method: 'POST', body: JSON.stringify({ game, status }) }),

  /** Sections personnalisées basées sur la bibliothèque de l'utilisateur connecté */
  getForYou: () => apiFetch('/games/for-you'),

  getReviews: (gameId: number) => apiFetch(`/games/${gameId}/reviews`),

  getGameStats: (gameId: number): Promise<{
    totalPlayers: number;
    byStatus: Record<string, number>;
    completionRate: number;
    avgRating: number | null;
    avgPlayTime: number | null;
    reviewCount: number;
  }> => apiFetch(`/games/${gameId}/stats`),

  getFriendsWhoPlayed: (gameId: number): Promise<{
    user: { id: string; username: string; displayName: string | null; avatarUrl: string | null; accentColor: string | null };
    status: string;
    rating: number | null;
    playTime: number;
  }[]> => apiFetch(`/games/${gameId}/friends`),

  upsertReview: (gameId: number, rating: number, body: string, hasSpoiler: boolean) =>
    apiFetch(`/games/${gameId}/reviews`, {
      method: 'POST',
      body: JSON.stringify({ rating, body, hasSpoiler }),
    }),
};

// ─── Library ──────────────────────────────────────────────────────────────────

export const libraryApi = {
  getMyLibrary: () => apiFetch('/library/me'),

  /** Map légère gameId → { id: entryId, status } — pour savoir quels jeux sont en bibliothèque et leur statut */
  getMyGameIds: (): Promise<Record<string, { id: string; status: string }>> => apiFetch('/library/me/ids'),

  /** Stats enrichies — byStatus + profil de goût pour la personnalisation */
  getMyStats: (): Promise<{
    total: number;
    byStatus: Record<string, number>;
    topGenres: string[];
    topPlatforms: string[];
  }> => apiFetch('/library/me/stats'),

  getDetailedStats: (): Promise<{
    total: number;
    totalPlayTime: number;
    completedCount: number;
    avgRating: number | null;
    byStatus: Record<string, number>;
    topGenres: { name: string; count: number; playTime: number }[];
    ratingDist: { rating: number; count: number }[];
    topByPlayTime: { title: string; coverUrl: string | null; playTime: number; status: string }[];
    activity: Record<string, number>;
  }> => apiFetch('/library/me/detailed-stats'),

  updateEntry: (entryId: string, data: object) =>
    apiFetch(`/library/entry/${entryId}`, { method: 'PATCH', body: JSON.stringify(data) }),

  updateBulkStatus: (entryIds: string[], status: string) =>
    apiFetch('/library/bulk', { method: 'PATCH', body: JSON.stringify({ entryIds, status }) }),

  removeEntry: (entryId: string) =>
    apiFetch(`/library/entry/${entryId}`, { method: 'DELETE' }),

  getPublicLibrary: (username: string) => apiFetch(`/library/user/${username}`),

  importCsv: (games: Array<{ title: string; status?: string; rating?: number | null; playTime?: number }>): Promise<{
    imported: number;
    skipped: number;
    notFound: number;
    total: number;
  }> => apiFetch('/library/import/csv', {
    method: 'POST',
    body: JSON.stringify({ games }),
  }),

  importSteam: (steamInput: string): Promise<{
    imported: number;
    skipped: number;
    notFound: number;
    total: number;
  }> => apiFetch('/library/import/steam', {
    method: 'POST',
    body: JSON.stringify({ steamInput }),
  }),
};

// ─── Users ────────────────────────────────────────────────────────────────────

export const usersApi = {
  getProfile: () => apiFetch('/users/me'),
  /** Profil public d'un autre utilisateur (renvoie 403 si isPublic=false). */
  getPublicProfile: (username: string) => apiFetch(`/users/${username}`),
  updateProfile: (data: object) =>
    apiFetch('/users/me', { method: 'PATCH', body: JSON.stringify(data) }),
  /** Recherche de joueurs publics par username ou displayName. */
  search: (q: string): Promise<{ id: string; username: string; displayName: string | null; avatarUrl: string | null; accentColor: string | null; bio: string | null; level: number; _count: { library: number } }[]> =>
    apiFetch(`/users/search?q=${encodeURIComponent(q)}`),
  /** Débloquer un easter egg via son code secret. */
  unlockEasterEgg: (code: string): Promise<{ unlocked: boolean; reason?: string; badge?: { label: string; icon: string; message: string; xp: number; color: string } }> =>
    apiFetch('/users/me/easter-egg', { method: 'POST', body: JSON.stringify({ code }) }),
  /** Mettre à jour les badges épinglés (max 5, IDs de badges gagnés). */
  updatePinnedBadges: (badgeIds: string[]): Promise<{ pinnedBadgeIds: string[] }> =>
    apiFetch('/users/me/pinned-badges', { method: 'PATCH', body: JSON.stringify({ badgeIds }) }),
};

// ─── Notifications ────────────────────────────────────────────────────────────

export const notificationsApi = {
  getUnread:  (): Promise<{ id: string; type: string; payload: any; createdAt: string }[]> =>
    apiFetch('/users/me/notifications'),
  getCount:   (): Promise<{ count: number }> =>
    apiFetch('/users/me/notifications/count'),
  markRead:   (ids?: string[]) =>
    apiFetch('/users/me/notifications/read', { method: 'PATCH', body: JSON.stringify({ ids }) }),
};

// ─── Social ───────────────────────────────────────────────────────────────────

export const socialApi = {
  follow:        (username: string) => apiFetch(`/social/follow/${username}`,   { method: 'POST' }),
  unfollow:      (username: string) => apiFetch(`/social/follow/${username}`,   { method: 'DELETE' }),
  isFollowing:   (username: string) => apiFetch(`/social/is-following/${username}`),
  getFollowers:  (username: string) => apiFetch(`/social/followers/${username}`),
  getFollowing:  (username: string) => apiFetch(`/social/following/${username}`),
  getStats:      (username: string) => apiFetch(`/social/stats/${username}`),
  getFeed:       (cursor?: string)  => apiFetch(cursor ? `/social/feed?cursor=${cursor}` : '/social/feed'),
  getGlobalFeed: (cursor?: string)  => apiFetch(cursor ? `/social/feed/global?cursor=${cursor}` : '/social/feed/global'),
  getCompatibility: (username: string) => apiFetch(`/social/compatibility/${username}`),
  // Blocage
  block:        (username: string) => apiFetch(`/social/block/${username}`, { method: 'POST' }),
  unblock:      (username: string) => apiFetch(`/social/block/${username}`, { method: 'DELETE' }),
  blockStatus:  (username: string): Promise<{ blockedByMe: boolean; blockedByThem: boolean }> =>
    apiFetch(`/social/block-status/${username}`),
  // Trending
  getTrending: (period: 'week' | 'month' | 'all' = 'week'): Promise<TrendingGame[]> =>
    apiFetch(`/social/trending?period=${period}`),
  getTrendingReviews: (period: 'week' | 'month' | 'all' = 'week'): Promise<TrendingReview[]> =>
    apiFetch(`/social/trending-reviews?period=${period}`),
  // Tags communautaires
  getGameTags:  (gameId: number): Promise<GameTag[]> =>
    apiFetch(`/social/tags/${gameId}`),
  addTag:    (gameId: number, tag: string): Promise<{ tag: string; added: boolean }> =>
    apiFetch(`/social/tags/${gameId}`, { method: 'POST', body: JSON.stringify({ tag }) }),
  removeTag: (gameId: number, tag: string): Promise<{ tag: string; added: boolean }> =>
    apiFetch(`/social/tags/${gameId}/${encodeURIComponent(tag)}`, { method: 'DELETE' }),
};

// ─── Comments ────────────────────────────────────────────────────────────────

export interface CommentUser {
  id: string; username: string; displayName: string | null;
  avatarUrl: string | null; accentColor: string | null;
}

export interface Comment {
  id: string; body: string; likeCount: number; parentId: string | null;
  createdAt: string; likedByMe?: boolean; user: CommentUser;
  replies?: (Comment & { likedByMe?: boolean })[];
}

export interface TrendingGame {
  game:           { id: number; title: string; coverUrl: string | null };
  avgRating:      number;
  reviewCount:    number;
  recentLikes:    number;
  recentComments: number;
  interactions:   number;
  score:          number;
}

export interface TrendingReview {
  id:         string;
  rating:     number;
  body:       string | null;
  hasSpoiler: boolean;
  createdAt:  string;
  likeCount:  number;
  user:       { id: string; username: string; displayName: string | null; avatarUrl: string | null; accentColor: string | null };
  game:       { id: number; title: string; coverUrl: string | null };
}

export interface GameTag {
  tag:   string;
  count: number;
  byMe:  boolean;
}

export const commentsApi = {
  getComments: (reviewId: string): Promise<Comment[]> =>
    apiFetch(`/comments/review/${reviewId}`),

  addComment: (reviewId: string, body: string, parentId?: string): Promise<Comment> =>
    apiFetch(`/comments/review/${reviewId}`, {
      method: 'POST',
      body: JSON.stringify({ body, parentId }),
    }),

  deleteComment: (commentId: string) =>
    apiFetch(`/comments/${commentId}`, { method: 'DELETE' }),

  toggleLike: (commentId: string): Promise<{ liked: boolean; count: number }> =>
    apiFetch(`/comments/${commentId}/like`, { method: 'POST' }),

  report: (targetType: 'REVIEW' | 'COMMENT' | 'USER', targetId: string, reason: string) =>
    apiFetch('/comments/report', {
      method: 'POST',
      body: JSON.stringify({ targetType, targetId, reason }),
    }),
};

// ─── Lists ────────────────────────────────────────────────────────────────────

export interface GameListSummary {
  id: string;
  title: string;
  description: string | null;
  isPublic: boolean;
  slug: string;
  createdAt: string;
  updatedAt: string;
  _count: { items: number };
  items: { game: { coverUrl: string | null } }[];
}

export const listsApi = {
  create: (title: string, description?: string, isPublic = true) =>
    apiFetch('/lists', { method: 'POST', body: JSON.stringify({ title, description, isPublic }) }),

  getMyLists: (): Promise<GameListSummary[]> =>
    apiFetch('/lists/me'),

  getListsForGame: (gameId: number): Promise<{ id: string; title: string; slug: string }[]> =>
    apiFetch(`/lists/me/game/${gameId}`),

  getPublicLists: (username: string): Promise<GameListSummary[]> =>
    apiFetch(`/lists/user/${username}`),

  getOne: (id: string) =>
    apiFetch(`/lists/${id}`),

  update: (id: string, data: { title?: string; description?: string; isPublic?: boolean }) =>
    apiFetch(`/lists/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),

  remove: (id: string) =>
    apiFetch(`/lists/${id}`, { method: 'DELETE' }),

  addItem: (listId: string, gameId: number, note?: string) =>
    apiFetch(`/lists/${listId}/items`, { method: 'POST', body: JSON.stringify({ gameId, note }) }),

  removeItem: (listId: string, gameId: number) =>
    apiFetch(`/lists/${listId}/items/${gameId}`, { method: 'DELETE' }),

  updateItemNote: (listId: string, gameId: number, note: string) =>
    apiFetch(`/lists/${listId}/items/${gameId}/note`, { method: 'PATCH', body: JSON.stringify({ note }) }),

  reorder: (listId: string, orderedGameIds: number[]) =>
    apiFetch(`/lists/${listId}/reorder`, { method: 'PATCH', body: JSON.stringify({ orderedGameIds }) }),

  explore: (q?: string): Promise<(GameListSummary & { user: { id: string; username: string; displayName: string | null; avatarUrl: string | null; accentColor: string | null } })[]> =>
    apiFetch(q ? `/lists/explore?q=${encodeURIComponent(q)}` : '/lists/explore'),
};

// ─── Likes ────────────────────────────────────────────────────────────────────

export const likesApi = {
  toggleReview: (reviewId: string): Promise<{ liked: boolean; count: number }> =>
    apiFetch(`/likes/review/${reviewId}`, { method: 'POST' }),

  toggleList: (listId: string): Promise<{ liked: boolean; count: number }> =>
    apiFetch(`/likes/list/${listId}`, { method: 'POST' }),

  reviewsStatus: (reviewIds: string[]): Promise<Record<string, { liked: boolean; count: number }>> =>
    apiFetch('/likes/reviews/status', { method: 'POST', body: JSON.stringify({ reviewIds }) }),

  listStatus: (listId: string): Promise<{ liked: boolean; count: number }> =>
    apiFetch(`/likes/list/${listId}/status`),

  reviewLikers: (reviewId: string): Promise<{ id: string; username: string; displayName: string | null; avatarUrl: string | null; accentColor: string | null }[]> =>
    apiFetch(`/likes/review/${reviewId}/likers`),
};

// ─── Utils ────────────────────────────────────────────────────────────────────

// Raccourcit les noms de plateformes pour les badges
// Ordre important : les chaînes plus spécifiques doivent passer AVANT les générales
// (ex: "playstation 5" avant "playstation", "wii u" avant "wii")
export function shortPlatforms(platforms: string): string[] {
  // [fragment à chercher (lowercase), badge affiché]
  const MAP: [string, string][] = [
    // PC / Desktop
    ['pc (microsoft windows)', 'PC'],
    ['windows',                'PC'],
    ['mac',                    'Mac'],
    ['linux',                  'Linux'],
    // PlayStation — du plus récent au plus ancien (ordre = priorité)
    ['playstation 5',          'PS5'],
    ['playstation 4',          'PS4'],
    ['playstation 3',          'PS3'],
    ['playstation 2',          'PS2'],
    ['playstation portable',   'PSP'],
    ['playstation vita',       'Vita'],
    ['playstation',            'PS1'],   // doit être après PS2-5
    // Xbox
    ['xbox series x|s',        'Series X'],
    ['xbox one',               'Xbox One'],
    ['xbox 360',               'X360'],
    ['xbox',                   'Xbox'],
    // Nintendo — Switch 2 en premier (doit précéder "switch" sinon avalé)
    ['nintendo switch 2',      'Switch 2'],
    ['nintendo switch',        'Switch'],
    ['wii u',                  'Wii U'],  // doit être avant "wii"
    ['wii',                    'Wii'],
    ['nintendo gamecube',      'GCN'],
    ['gamecube',               'GCN'],
    ['nintendo 64',            'N64'],
    ['super nintendo',         'SNES'],
    ['nintendo entertainment', 'NES'],
    // Portables Nintendo
    ['new nintendo 3ds',       'N3DS'],
    ['nintendo 3ds',           '3DS'],
    ['nintendo ds',            'DS'],
    ['game boy advance',       'GBA'],
    ['game boy color',         'GBC'],
    ['game boy',               'GB'],    // doit être après GBA et GBC
    ['virtual boy',            'VBoy'],
    // Sega
    ['sega dreamcast',         'Dreamcast'],
    ['sega saturn',            'Saturn'],
    ['sega mega drive',        'MD'],
    ['sega genesis',           'MD'],
    ['sega 32x',               '32X'],
    ['sega game gear',         'GG'],
    ['sega cd',                'SCD'],
    ['sega master',            'SMS'],
    // Mobile
    ['android',                'Android'],
    ['ios',                    'iOS'],
    // Autre
    ['arcade',                 'Arcade'],
    ['stadia',                 'Stadia'],
  ];

  const raw = platforms.split(',').map((p) => p.trim().toLowerCase());
  const mapped = raw.map((p) => {
    for (const [key, val] of MAP) {
      if (p.includes(key)) return val;
    }
    return null;
  }).filter(Boolean) as string[];

  // Dédupliquer et limiter à 4 (on en montre un de plus pour les multi-plateformes)
  return [...new Set(mapped)].slice(0, 4);
}

export function formatMinutes(minutes: number): string {
  if (!minutes) return '0h';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h${m}m` : `${h}h`;
}

export const STATUS_LABELS: Record<string, string> = {
  WISHLIST: '🔖 Wishlist',
  BACKLOG: '📦 Backlog',
  PLAYING: '🎮 En cours',
  COMPLETED: '✅ Terminé',
  DROPPED: '❌ Abandonné',
  FULL_COMPLETED: '🏆 Platinée',
};

export const STATUS_COLORS: Record<string, string> = {
  WISHLIST: 'bg-purple-600',
  BACKLOG: 'bg-slate-600',
  PLAYING: 'bg-blue-600',
  COMPLETED: 'bg-green-600',
  DROPPED: 'bg-red-600',
  FULL_COMPLETED: 'bg-yellow-500',
};
