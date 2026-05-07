# Gametracker — Context pour nouvelle session

## Vue d'ensemble du projet

Application de suivi de jeux vidéo (type Backloggd / HLTB perso).  
**Stack** : Next.js 15 (App Router, `'use client'`) · NestJS · Prisma · PostgreSQL · IGDB API (via Twitch OAuth) · Tailwind v4

```
Gametracker/
├── client/          # Next.js 15 — port 3001
│   ├── app/
│   │   ├── page.tsx              # Page d'accueil + recherche
│   │   ├── globals.css           # Thèmes AMOLED / Navy / Cyber
│   │   ├── NavBar.tsx            # Navigation + thèmes
│   │   ├── library/page.tsx      # Bibliothèque utilisateur
│   │   └── games/[id]/page.tsx   # Page détail d'un jeu
│   └── lib/
│       └── api.ts                # Toutes les fonctions fetch vers le backend
│
└── server/          # NestJS — port 3000
    ├── src/
    │   ├── games/
    │   │   ├── games.service.ts   # ← Fichier principal (IGDB, Steam, CheapShark)
    │   │   └── games.controller.ts
    │   ├── library/
    │   │   ├── library.service.ts
    │   │   └── library.controller.ts
    │   ├── users/
    │   └── auth/
    └── prisma/
        └── schema.prisma
```

---

## Prisma Schema (état actuel)

```prisma
model User {
  id        String   @id @default(uuid())
  email     String   @unique
  username  String   @unique
  password  String
  avatarUrl String?
  bio       String?
  createdAt DateTime @default(now())

  library        UserGame[]
  mains          UserCharacter[]
  scheduleEvents ScheduleEvent[]
  reviews        Review[]
}

model Game {
  id                      Int      @id
  title                   String
  coverUrl                String?
  platform                String?
  summary                 String?
  genres                  String?  // JSON: ["RPG","Action"]
  developer               String?
  publisher               String?
  timeToBeatMain          Int?     // minutes (histoire principale HLTB)
  timeToBeatSides         Int?     // minutes (rush)
  timeToBeatCompletionist Int?     // minutes (100%)
  gameModes               String?  // ex: "Single player,Multiplayer,Co-operative"

  usersWhoOwn UserGame[]
  characters  Character[]
  reviews     Review[]
}

model UserGame {
  id     String @id @default(uuid())
  userId String
  user   User   @relation(fields: [userId], references: [id])
  gameId Int
  game   Game   @relation(fields: [gameId], references: [id])

  status        GameStatus @default(BACKLOG)
  playTime      Int        @default(0)   // minutes
  rating        Int?       // 1-10
  notes         String?
  isFavorite    Boolean    @default(false)
  speedrunPB    Int?       // secondes
  ownedPlatform String?    // ex: "PC", "PS5", "Switch"

  addedAt   DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([userId, gameId])
}

model Review {
  id        String   @id @default(uuid())
  userId    String
  user      User     @relation(fields: [userId], references: [id])
  gameId    Int
  game      Game     @relation(fields: [gameId], references: [id])
  rating    Int
  body      String?
  hasSpoiler Boolean @default(false)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([userId, gameId])
}

model Character {
  id       Int     @id @default(autoincrement())
  name     String
  role     String?
  imageUrl String?
  gameId   Int
  game     Game @relation(fields: [gameId], references: [id])
  usersWhoMain UserCharacter[]
}

model UserCharacter {
  id          String    @id @default(uuid())
  userId      String
  user        User      @relation(fields: [userId], references: [id])
  characterId Int
  character   Character @relation(fields: [characterId], references: [id])
  isMain      Boolean   @default(true)
  rank        String?
  notes       String?
  winRate     Float?
  @@unique([userId, characterId])
}

model ScheduleEvent {
  id          String    @id @default(uuid())
  userId      String
  user        User      @relation(fields: [userId], references: [id])
  title       String
  startTime   DateTime
  endTime     DateTime
  type        EventType
  isCompleted Boolean   @default(false)
}

enum GameStatus {
  WISHLIST
  BACKLOG
  PLAYING
  COMPLETED
  DROPPED
  FULL_COMPLETED
}

enum EventType {
  STORY
  TRAINING
}
```

---

## client/lib/api.ts (complet)

```typescript
const API_URL = 'http://localhost:3000';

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

async function apiFetch(path: string, options: RequestInit = {}) {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Erreur serveur' }));
    throw new Error(err.message || `Erreur ${res.status}`);
  }
  return res.json();
}

export const authApi = {
  register: (email: string, username: string, password: string) =>
    apiFetch('/auth/register', { method: 'POST', body: JSON.stringify({ email, username, password }) }),
  login: (email: string, password: string) =>
    apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
};

export const gamesApi = {
  getHomeData: () => apiFetch('/games/home'),
  search: (query: string, platformIds?: number[]) => {
    let url = `/games/search?query=${encodeURIComponent(query)}`;
    if (platformIds?.length) url += `&platforms=${platformIds.join(',')}`;
    return apiFetch(url);
  },
  getById: (id: number) => apiFetch(`/games/${id}`),
  suggest: (query: string): Promise<{ id: number; name: string; coverUrl: string | null; releaseYear: number | null }[]> =>
    apiFetch(`/games/suggest?query=${encodeURIComponent(query)}`),
  addToCollection: (game: object, status?: string) =>
    apiFetch('/games/add', { method: 'POST', body: JSON.stringify({ game, status }) }),
  getReviews: (gameId: number) => apiFetch(`/games/${gameId}/reviews`),
  upsertReview: (gameId: number, rating: number, body: string, hasSpoiler: boolean) =>
    apiFetch(`/games/${gameId}/reviews`, { method: 'POST', body: JSON.stringify({ rating, body, hasSpoiler }) }),
};

export const libraryApi = {
  getMyLibrary: () => apiFetch('/library/me'),
  getMyGameIds: (): Promise<Record<string, string>> => apiFetch('/library/me/ids'),
  updateEntry: (entryId: string, data: object) =>
    apiFetch(`/library/entry/${entryId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  updateBulkStatus: (entryIds: string[], status: string) =>
    apiFetch('/library/bulk', { method: 'PATCH', body: JSON.stringify({ entryIds, status }) }),
  removeEntry: (entryId: string) =>
    apiFetch(`/library/entry/${entryId}`, { method: 'DELETE' }),
  getPublicLibrary: (username: string) => apiFetch(`/library/user/${username}`),
};

export const usersApi = {
  getProfile: () => apiFetch('/users/me'),
  updateProfile: (data: object) =>
    apiFetch('/users/me', { method: 'PATCH', body: JSON.stringify(data) }),
};

export function shortPlatforms(platforms: string): string[] {
  const MAP: [string, string][] = [
    ['pc (microsoft windows)', 'PC'], ['windows', 'PC'], ['mac', 'Mac'], ['linux', 'Linux'],
    ['playstation 5', 'PS5'], ['playstation 4', 'PS4'], ['playstation 3', 'PS3'],
    ['playstation 2', 'PS2'], ['playstation portable', 'PSP'], ['playstation vita', 'Vita'],
    ['playstation', 'PS1'],
    ['xbox series x|s', 'Series X'], ['xbox one', 'Xbox One'], ['xbox 360', 'X360'], ['xbox', 'Xbox'],
    ['nintendo switch 2', 'Switch 2'], ['nintendo switch', 'Switch'],
    ['wii u', 'Wii U'], ['wii', 'Wii'], ['nintendo gamecube', 'GCN'], ['gamecube', 'GCN'],
    ['nintendo 64', 'N64'], ['super nintendo', 'SNES'], ['nintendo entertainment', 'NES'],
    ['new nintendo 3ds', 'N3DS'], ['nintendo 3ds', '3DS'], ['nintendo ds', 'DS'],
    ['game boy advance', 'GBA'], ['game boy color', 'GBC'], ['game boy', 'GB'],
    ['virtual boy', 'VBoy'],
    ['sega dreamcast', 'Dreamcast'], ['sega saturn', 'Saturn'], ['sega mega drive', 'MD'],
    ['sega genesis', 'MD'], ['sega 32x', '32X'], ['sega game gear', 'GG'],
    ['sega cd', 'SCD'], ['sega master', 'SMS'],
    ['android', 'Android'], ['ios', 'iOS'],
    ['arcade', 'Arcade'], ['stadia', 'Stadia'],
  ];
  const raw = platforms.split(',').map((p) => p.trim().toLowerCase());
  const mapped = raw.map((p) => {
    for (const [key, val] of MAP) { if (p.includes(key)) return val; }
    return null;
  }).filter(Boolean) as string[];
  return [...new Set(mapped)].slice(0, 4);
}

export function formatMinutes(minutes: number): string {
  if (!minutes) return '0h';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h${m}m` : `${h}h`;
}

export const STATUS_LABELS: Record<string, string> = {
  WISHLIST: '🔖 Wishlist', BACKLOG: '📦 Backlog', PLAYING: '🎮 En cours',
  COMPLETED: '✅ Terminé', DROPPED: '❌ Abandonné', FULL_COMPLETED: '🏆 Platinée',
};

export const STATUS_COLORS: Record<string, string> = {
  WISHLIST: 'bg-purple-600', BACKLOG: 'bg-slate-600', PLAYING: 'bg-blue-600',
  COMPLETED: 'bg-green-600', DROPPED: 'bg-red-600', FULL_COMPLETED: 'bg-yellow-500',
};
```

---

## Fonctionnalités implémentées

### Page d'accueil (`client/app/page.tsx`)
- Barre de recherche avec **autocomplete** (dropdown fixed-position pour éviter les z-index issues)
- **Filtres plateforme** : PC, PlayStation (PS5/4/3/2/PSP/Vita/PS1), Xbox (Series X/One/360), Nintendo (Switch 2/Switch/Wii U/Wii/GCN/N64/SNES/NES/3DS/DS/GBA/GBC/GB)
  - Switch 2 = IGDB ID 471, regex `/nintendo switch 2/i`
- **Tri** : Pertinence / ↓ Récent / ↑ Ancien (côté client sur 200 résultats pré-fetchés)
- **Sections homepage** : Spotlight (carousel 6s), Sorties récentes, À venir, Top du moment, RPG, Action & Shooter, Indé, 🏆 GOTY & Chefs-d'œuvre, Compétitif & PvP, Free to Play, Zone Rétro (Nintendo/PS/Xbox/Other)
- **SectionNav** : barre de pills scrollable au-dessus du Spotlight — 10 raccourcis (🆕🔥📅⚔️💥🎨🏆🎯🆓🕹️) qui scroll-to chaque section. Ancres `id="section-{key}"` sur chaque `<section>`.
- **Score coloré** : `ratingColor()` — badge note rouge/jaune/vert/cyan selon la valeur (< 70 / 70-79 / 80-89 / 90+)
- **Badge 🔥 Tendance** : `hotCount={3}` sur "Top du moment" → badge orange sur les 3 premiers tiles
- **Sections personnalisées** : ordre des genres réorganisé selon `topGenres` du profil utilisateur, badge "Pour toi" sur les 2 premières sections matchées
- Ajout à la bibliothèque depuis la home avec choix de statut
- Thèmes : AMOLED, Navy, Cyber (via `html[data-theme]` + `!important` en CSS car Tailwind v4 inline les couleurs au build)
- Event `gt:clear-search` (CustomEvent) pour reset la recherche depuis NavBar

#### Cohérence des sections — règles IGDB genres
| Section | Query IGDB | Tri | Note |
|---------|-----------|-----|------|
| RPG | `genres = 12`, rating ≥77, count ≥20 | `total_rating_count desc` | Witcher 3, BG3, Elden Ring en premier (plus populaires) |
| Action & Shooter | `genres = 25\|5\|4` STRICT (pas genre 31 !), rating ≥78, count ≥25 | `total_rating_count desc` | Exclusion genre 31 (Adventure) = fini Life is Strange dans Action |
| Indé | `genres = 32` strict, rating ≥72, count ≥5 | `total_rating_count desc` | Tri popularité → Hollow Knight, Celeste, Hades avant jeux obscurs |
| GOTY | rating ≥88, count ≥50 | `first_release_date desc` | BG3, Elden Ring, GoW Ragnarök en premier |
| Compétitif / PvP | Nom EXACT hardcodé | `total_rating_count desc` | CS2, Valorant, LoL, Dota 2, Overwatch 2, Fortnite, Apex, Rocket League, R6S… |
| Free to Play | Nom EXACT hardcodé F2P confirmés | `total_rating_count desc` | Warframe, Genshin, Destiny 2, TF2, Lost Ark, Guild Wars 2, Path of Exile… |
| ~~Steam trending~~ | SUPPRIMÉ | — | Doublon avec "Top du moment" |

Technique : `cleanPvp()` = variante de `clean()` sans le filtre `isMobileOrBrowser` pour que Clash Royale/CS:GO passent.

### Page bibliothèque (`client/app/library/page.tsx`)
- **Filtres** : par statut + par mode de jeu (🎮 Solo / 👥 Multi / 🤝 Coop / Tous)
- **Tri** : date ajout, A→Z, statut, note, temps joué
- **Vues** : liste et grille
- **Sélection multiple** : bulk changement statut + suppression
- **QuickPicker** : changement rapide de statut depuis le badge (mini-dropdown)
- **Panel d'édition** latéral :
  - Statut (6 boutons) — au clic, pré-remplit automatiquement les heures si le champ est vide
  - Temps de jeu (en heures décimales) avec **suggestions HLTB** :
    - Si HLTB absent en DB → fetch background via `/games/:id` au moment de l'ouverture du panel
    - Données fusionnées : `ttbMain = g.timeToBeatMain ?? localTtb?.main ?? null`
    - **Jeux purement multi** (`isPureMulti`) : affiche ♾️ "Jeu sans fin définie" à la place des suggestions
  - Badges mode : 🎮 Solo (bleu), 👥 Multi (violet), 🤝 Coop (vert émeraude)
  - Speedrun PB (format HH:MM:SS)
  - Plateforme possédée (boutons depuis les plateformes du jeu)
  - Note 1-10
  - Notes texte

### Backend `games.service.ts` (points clés)

**IGDB :**
- `game_time_to_beat` est un **endpoint séparé** — PAS un sous-champ expandable du endpoint `games` (les deux approches retournent HTTP 400)
  - ✅ Correct : `igdbPost('fields hastly, normally, completely; where game = ${id}; limit 1;', 'game_time_to_beat')`
  - ❌ Incorrect (400) : `fields game_time_to_beat.hastly/hastily/...` dans le endpoint `games`
  - Champs : `hastly` (rush), `normally` (main story), `completely` (completionist), en **secondes** → diviser par 60
- `addToCollection` : deux requêtes IGDB parallèles — game_modes + game_time_to_beat, stocke en DB
- `getById` : deux requêtes IGDB parallèles (games + game_time_to_beat via `fetchTtb()`), cache en DB (fire & forget)

**Steam trending :**
- Utilise **SteamSpy** (`https://steamspy.com/api.php?request=top100in2weeks`) car ISteamCharts a été supprimé (404)
- Renvoie un objet `{ appid: { appid, name, players_2weeks, ... } }` → transformer avec `Object.values()`
- Cross-référence IGDB via `external_games.uid`

**Filtres anti-junk :**
- `isMobileOrBrowser` : exclut jeux mobile/browser-only
- `isJunk` : exclut kaizo, homebrew, ROM hack keywords
- `isRetroHack` : sorti après 2020 exclusivement sur consoles rétro → exclu
- `deduplicateByName` : normalise les noms ("Jeu - Edition Spéciale" → "jeu"), garde le plus populaire

**Caches :**
- Homepage : 15 min en mémoire
- Steam trending : 30 min en mémoire

---

## HLTB auto-fill timing — RÉSOLU ✅

Flag `statusChangedByUser` (boolean state) ajouté dans `EditPanel` (`client/app/library/page.tsx`) :
- Reset dans `useEffect [entry?.id]`
- Set dans `handleStatusChange`
- Nouveau `useEffect` sur `[localTtb]` qui remplit les heures rétroactivement si le statut a été changé avant l'arrivée des données HLTB

---

## Gotchas importants

| Sujet | Détail |
|-------|--------|
| **Tailwind v4** | Les couleurs sont inlinées au build → les CSS variables ne peuvent pas être surchargées à runtime. Utiliser `!important` sur les classes directement dans `globals.css` |
| **Autocomplete z-index** | `position: sticky` sur la search bar crée un stacking context → le dropdown doit être `position: fixed` avec `getBoundingClientRect()` et rendu à la fin du JSX |
| **`gt:clear-search`** | CustomEvent dispatché depuis NavBar pour resetter l'état de recherche dans page.tsx (pas de prop drilling) |
| **IGDB `game_time_to_beat`** | **Endpoint séparé** (`'game_time_to_beat'`), PAS un sous-champ du endpoint `games`. `where game = ${id}`. Champs : `hastly`, `normally`, `completely` (secondes → /60). Méthode `fetchTtb(id)` dans games.service.ts |
| **IGDB `game_modes.name`** | Valeurs possibles : "Single player", "Multiplayer", "Co-operative", "Split screen", "MMO", "Battle Royale" |
| **Switch 2 IGDB ID** | 471 (estimation — vérifier si les jeux Switch 2 apparaissent correctement) |
| **SteamSpy** | Répond parfois lentement (timeout 8s). Renvoie un objet, pas un array → `Object.values()` |
| **library `include: { game: true }`** | Retourne tous les champs du modèle Game (dont `gameModes`, `timeToBeatMain`, etc.) automatiquement |
| **`addToCollection` timing** | Fetch IGDB (modes + TTB) AVANT l'upsert → les données sont en DB au moment du retour frontend. Mais nécessite que le serveur NestJS soit redémarré pour prendre effet |

---

## NavBar (`client/app/NavBar.tsx`) ✅
- Badge bleu sur "Bibliothèque" indiquant le nombre de jeux en statut PLAYING
- Endpoint léger `GET /library/me/stats` (sans les entrées) — utilisé uniquement pour ce badge
- Se rafraîchit à chaque changement de route (`useEffect [pathname]`)

## Reviews avec liens profil (`client/app/games/[id]/page.tsx`) ✅
- Avatar + username dans chaque review cliquable → `/u/[username]`

## HLTB — BLOQUÉ ⛔
- `howlongtobeat` npm v1.8.0 → 404 (HLTB a changé son API)
- Endpoint IGDB `game_time_to_beat` → 404 (endpoint supprimé)
- `fetchTtb()` dans games.service.ts retourne `{ null, null, null }` silencieusement
- **TODO** : trouver alternative (scraping direct HLTB, autre API)

## Fonctionnalités supplémentaires implémentées

### Page profil public (`client/app/u/[username]/page.tsx`) ✅
- Route : `/u/[username]`
- Utilise `libraryApi.getPublicLibrary(username)` (endpoint `GET /library/user/:username`)
- Affiche : avatar, bio, stats (jeux, temps, terminés, note moyenne), répartition par statut, top genres, grille de jeux filtrée par statut
- Lien "Mon profil public" ajouté dans `/profile`
- Calcul genres et note moyenne côté client depuis les entrées

---

## Design — Neon Galaxy (`globals.css` + `layout.tsx` + `NavBar.tsx` + `page.tsx`) ✅

### Identité visuelle "Neon Galaxy"
- **Font** : Space Grotesk (Google Fonts via `next/font/google`) remplace Geist
- **Palette** : deep navy-black `#080d17` (bg-slate-900) · `#0d1526` (bg-slate-800) · `#142038` (bg-slate-700)
- **Accents** : violet `#7c3aed` (primaire) · cyan `#06b6d4` (secondaire) — gradient `135deg`
- **Effets** :
  - Scrollbar custom (thin, violet/cyan via `::-webkit-scrollbar` + `scrollbar-color`)
  - `.badge-pulse` animation sur le badge PLAYING
  - `.card-hover` : translateY(-2px) + box-shadow violet sur hover
  - `.gradient-border` pseudo-element trick pour bordures dégradées
  - `.skeleton` shimmer animation pour loading states
- **NavBar** : logo SVG controller + texte GAME|TRACKER, gradient violet→cyan
  - Active link state : `bg-white/8 border border-white/10`
  - Badge violet pulsant sur PLAYING count
  - Bouton S'inscrire gradient violet→cyan avec glow
- **Homepage** : search button gradient, spotlight genre tags violet, section headers avec barre accent verticale
  - GameTile : hover `-translate-y-0.5` + shadow violet
  - GameTile "Ajouter" button gradient
  - Scroll arrows hover violet
  - Autocomplete dropdown avec outline violet subtle
- **Thèmes existants** compatibles : les `html[data-theme="..."]` ont spécificité > règles globales → OK

### Note technique
Les overrides Neon Galaxy (sans sélecteur préfixe) ont une spécificité inférieure aux règles `html[data-theme="..."]` existantes. L'ordre CSS garantit que les thèmes alternatifs (AMOLED/Navy/Cyber) s'appliquent correctement par-dessus.

---

## Stats avancées profil (`client/app/profile/page.tsx`) ✅
- **Recharts** installé côté client
- **Backend** (`users.service.ts`) — nouvelles données dans `getProfile` :
  - `activityByMonth` : jeux ajoutés + terminés par mois (12 derniers mois)
  - `byPlatform` : répartition par `ownedPlatform` (top 8)
  - `ratingDistribution` : count par note 1-10
  - `completionRate` : % jeux commencés → terminés
  - `startedCount` : nb jeux démarrés
- **Frontend** — nouveaux widgets :
  - Carte "Taux completion" (5ème stat card)
  - Bar chart double "Activité — 12 derniers mois" (ajoutés/terminés)
  - Bar chart horizontal "Distribution des notes" (coloré vert/jaune/rouge)
  - Donut chart "Plateformes" (visible si ownedPlatform renseigné)
  - Tooltip sombre personnalisé `DarkTooltip`

---

## Optimisations appliquées (code review 2026-04-24)

### Sécurité
- **`jwt.strategy.ts`** : suppression du fallback `|| 'gametracker_secret_key'` — secret JWT doit être défini via env
- **`main.ts`** : guard `process.exit(1)` si `JWT_SECRET` absent + CORS restreint à `CORS_ORIGIN` (env, fallback `localhost:3001`) + `ValidationPipe({ whitelist: true, transform: true })` global
- **`games.service.ts`** : sanitisation IGDB plus stricte (regex accepte uniquement alphanum + accents + `-'`, max 100 chars) + validation `VALID_STATUSES` dans `addToCollection` + `safeStatus` au lieu de cast `as any`
- **`client/lib/api.ts`** : `API_URL` depuis `NEXT_PUBLIC_API_URL` (env) + auto-logout 401 dans `apiFetch` (clearAuth + redirect `/login`)

### Performance backend
- **`games.service.ts`** : token Twitch avec expiration (`tokenExpiresAt`) — regénération auto 5 min avant expiry
- **`users.service.ts`** : `activityByMonth` O(N×12) → O(N) avec Map d'index + `forEach` unique ; `ratingDistribution` O(N×10) → O(N) avec tableau de buckets
- **`games.service.ts`** : fire & forget `.catch(() => {})` → `.catch((e) => console.warn(...))`

### Performance frontend
- **`library/page.tsx`** : `filtered` dans `useMemo([data?.entries, filterStatus, search, filterMode, sortBy])` + `selectAll` dans `useCallback([filtered])` + `saveEntry` avec mise à jour optimiste (no refetch) + `fetchLibrary` ne redirige plus sur toute erreur (401 géré par apiFetch)
- **`NavBar.tsx`** : cache module-level `statsCache` (TTL 2 min) — évite un appel `/library/me/stats` à chaque navigation
- **`u/[username]/page.tsx`** : `topGenres`, `averageRating`, `filteredEntries` dans `useMemo` — évite les `JSON.parse` à chaque render

### Variables d'environnement à ajouter en prod
```
JWT_SECRET=<secret-fort>
CORS_ORIGIN=https://votre-domaine.com
NEXT_PUBLIC_API_URL=https://api.votre-domaine.com
```

---

## Roadmap / idées futures (vision utilisateur)

- **Personnages / mains** (déjà en schema) : suivi des persos principaux dans les jeux de combat, rank, winrate
- **Planification** (déjà en schema) : ScheduleEvent pour sessions de jeu (STORY / TRAINING)
- **Import Steam** : SteamID → GetOwnedGames → match IGDB appid → import en masse
- **Suivre des utilisateurs** : feed d'activité, recommandations
- **Pagination** : bibliothèque et recherche

---

## Commandes de démarrage

```bash
# Backend (port 3000)
cd server && npm run start:dev

# Frontend (port 3001)
cd client && npm run dev

# Appliquer une migration Prisma
cd server && npx prisma db push
```
