/* eslint-disable */
import { Injectable, HttpException, HttpStatus, OnModuleInit } from '@nestjs/common';
import axios from 'axios';
import { PrismaService } from '../prisma.service';
import { GamificationService } from '../gamification/gamification.service';
import { SocialService } from '../social/social.service';

// ─── Mapping genre IGDB name → canonical genre ID ───────────────────────────

const GENRE_NAME_TO_ID: Record<string, number> = {
  'Role-playing (RPG)': 12,
  'Shooter': 5,
  "Hack and slash/Beat 'em up": 25,
  'Fighting': 4,
  'Platform': 8,
  'Adventure': 31,
  'Sport': 14,
  'Racing': 10,
  'Strategy': 15,
  'Real Time Strategy (RTS)': 15,
  'Turn-based strategy (TBS)': 15,
  'Indie': 32,
  'Simulator': 13,
  'Puzzle': 9,
  'Arcade': 33,
  'Visual Novel': 34,
  'Point-and-click': 2,
};

// ─── Sections disponibles par genre (fetched à la demande) ───────────────────

const GENRE_SECTION_DEFS: Record<number, { title: string; where: string }> = {
  12: { title: 'RPG',           where: 'genres = 12 & total_rating >= 77 & total_rating_count >= 15 & first_release_date >= 1262304000' },
  5:  { title: 'FPS & Tir',    where: 'genres = 5 & total_rating >= 76 & total_rating_count >= 10 & first_release_date >= 1262304000' },
  25: { title: 'Hack & Slash', where: 'genres = 25 & total_rating >= 76 & total_rating_count >= 10 & first_release_date >= 1262304000' },
  4:  { title: 'Combat',        where: 'genres = 4 & total_rating >= 73 & total_rating_count >= 8 & first_release_date >= 1262304000' },
  8:  { title: 'Plateformes',  where: 'genres = 8 & total_rating >= 76 & total_rating_count >= 10' },
  31: { title: 'Aventure',     where: 'genres = 31 & total_rating >= 76 & total_rating_count >= 15 & first_release_date >= 1262304000' },
  14: { title: 'Sport',         where: 'genres = 14 & total_rating >= 73 & total_rating_count >= 8 & first_release_date >= 1262304000' },
  10: { title: 'Course',        where: 'genres = 10 & total_rating >= 73 & total_rating_count >= 8 & first_release_date >= 1262304000' },
  15: { title: 'Stratégie',    where: '(genres = 15 | genres = 16 | genres = 11) & total_rating >= 75 & total_rating_count >= 8' },
  32: { title: 'Indé',          where: 'genres = 32 & total_rating >= 76 & total_rating_count >= 10' },
  13: { title: 'Simulation',   where: 'genres = 13 & total_rating >= 73 & total_rating_count >= 8' },
  9:  { title: 'Puzzle',        where: 'genres = 9 & total_rating >= 75 & total_rating_count >= 8' },
  33: { title: 'Arcade',        where: 'genres = 33 & total_rating >= 70 & total_rating_count >= 5' },
  34: { title: 'Visual Novel', where: 'genres = 34 & total_rating >= 73 & total_rating_count >= 5' },
  2:  { title: 'Point & Click', where: 'genres = 2 & total_rating >= 73 & total_rating_count >= 5' },
};

// ─── Helper pour normaliser les URLs IGDB (qui commencent parfois par //) ────
function fixUrl(url: string | undefined | null, size: string): string | null {
  if (!url) return null;
  const full = url.startsWith('//') ? 'https:' + url : url;
  return full.replace('t_thumb', size);
}

const FR_MONTHS = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];

function mapGameCard(game: any) {
  const ts = game.first_release_date;
  const d  = ts ? new Date(ts * 1000) : null;
  return {
    id: game.id,
    name: game.name,
    category: game.category,
    releaseYear: d ? d.getFullYear() : null,
    releaseDate: d ? `${FR_MONTHS[d.getMonth()]} ${d.getFullYear()}` : null,
    releaseDateIso: d ? d.toISOString().split('T')[0] : null,
    platforms: game.platforms?.map((p: any) => p.name).join(', ') || 'Multi',
    coverUrl: fixUrl(game.cover?.url, 't_cover_big'),
    totalRating: game.total_rating ? Math.round(game.total_rating) : null,
  };
}

@Injectable()
export class GamesService implements OnModuleInit {
  private clientId = process.env.TWITCH_CLIENT_ID;
  private clientSecret = process.env.TWITCH_CLIENT_SECRET;
  private accessToken = '';
  private tokenExpiresAt = 0;

  // ─── Cache homepage (15 min) + Steam (30 min) + personnalisé (30 min) ───────
  // homeCache : data = sections affichables + spotlightPool = pool des candidats spotlight.
  // Le spotlight final est re-tiré aléatoirement à chaque requête (pondéré par hype/note).
  private homeCache:         { data: any; spotlightPool: any[]; expiresAt: number } | null = null;
  private steamCache:        { data: any[];  expiresAt: number } | null = null;
  private readonly personalizedCache = new Map<string, { data: any[]; expiresAt: number }>();
  private readonly HOME_CACHE_TTL         = 15 * 60 * 1000;
  private readonly STEAM_CACHE_TTL        = 30 * 60 * 1000;
  private readonly PERSONALIZED_CACHE_TTL = 30 * 60 * 1000;

  // Version du cache — incrémenter à chaque changement de structure des sections
  private readonly CACHE_VERSION = 7;

  constructor(
    private prisma: PrismaService,
    private gamification: GamificationService,
    private social: SocialService,
  ) {
    this.homeCache  = null;
    this.steamCache = null;
  }

  /** Lance le backfill de genres en arrière-plan au démarrage */
  async onModuleInit() {
    this.backfillGenres().catch((e) =>
      console.error('❌ Backfill genres failed:', e.message),
    );
  }

  private async backfillGenres() {
    const missing = await this.prisma.game.findMany({
      where: { genres: null },
      select: { id: true },
    });
    if (!missing.length) {
      console.log('✅ Backfill genres: rien à faire');
      return;
    }

    console.log(`🔄 Backfill genres: ${missing.length} jeux sans genres, requête IGDB…`);

    // IGDB limite à 500 résultats — on traite par batches de 200 IDs
    const BATCH = 200;
    let updated = 0;
    for (let i = 0; i < missing.length; i += BATCH) {
      const ids = missing.slice(i, i + BATCH).map((g) => g.id).join(',');
      try {
        const raw = await this.igdbPost(
          `fields genres.name; where id = (${ids}); limit ${BATCH};`,
        );
        await Promise.all(
          raw.map((g: any) => {
            const names = g.genres?.map((genre: any) => genre.name) ?? [];
            if (!names.length) return Promise.resolve();
            updated++;
            return this.prisma.game.update({
              where: { id: g.id },
              data: { genres: JSON.stringify(names) },
            });
          }),
        );
        if (missing.length > BATCH) await this.sleep(300);
      } catch (e: any) {
        console.error('❌ Backfill batch failed:', e.message);
      }
    }
    console.log(`✅ Backfill genres terminé: ${updated}/${missing.length} jeux mis à jour`);
  }

  private async getAccessToken() {
    if (this.accessToken && Date.now() < this.tokenExpiresAt) return this.accessToken;
    try {
      const response = await axios.post('https://id.twitch.tv/oauth2/token', null, {
        params: {
          client_id: this.clientId,
          client_secret: this.clientSecret,
          grant_type: 'client_credentials',
        },
      });
      this.accessToken = response.data.access_token;
      this.tokenExpiresAt = Date.now() + (response.data.expires_in - 300) * 1000; // 5 min de marge
      return this.accessToken;
    } catch (error) {
      throw new HttpException('Service IGDB indisponible', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  private async igdbPost(query: string, endpoint = 'games'): Promise<any[]> {
    const shortQuery = query.trim().replace(/\s+/g, ' ').slice(0, 120);
    try {
      const token = await this.getAccessToken();
      const response = await axios.post(`https://api.igdb.com/v4/${endpoint}`, query, {
        headers: {
          'Client-ID': this.clientId,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain',
          Accept: 'application/json',
        },
      });
      const data = response.data;

      // IGDB renvoie parfois un objet d'erreur (non-tableau) même en HTTP 200
      if (!Array.isArray(data)) {
        console.error('❌ IGDB réponse inattendue (pas un tableau):', JSON.stringify(data).slice(0, 300));
        return [];
      }

      // IGDB renvoie parfois [{status:400, title:"..."}] en HTTP 200
      if (data.length > 0 && data[0]?.status && data[0]?.title) {
        console.error(`❌ IGDB erreur API: ${data[0].status} – ${data[0].title}`);
        console.error(`   Query: ${shortQuery}`);
        return [];
      }

      return data;
    } catch (error: any) {
      console.error('❌ IGDB HTTP error:', error.response?.status, JSON.stringify(error.response?.data).slice(0, 300));
      console.error(`   Query: ${shortQuery}`);
      return [];
    }
  }

  // Pause entre requêtes pour respecter le rate limit IGDB (4 req/s)
  private sleep(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ─── Filtres communs (anti-junk) ────────────────────────────────────────────

  private isMobileOrBrowser(game: any): boolean {
    if (!game.platforms) return true;
    const pNames = game.platforms.map((p: any) => p.name.toLowerCase());
    if (pNames.some((n: string) => n.includes('browser'))) return true;
    return pNames.every(
      (n: string) => n.includes('android') || n.includes('ios') || n.includes('mobile'),
    );
  }

  private isJunk(game: any): boolean {
    const titleLower = (game.name || '').toLowerCase();
    const junkWords = ['kaizo', 'homebrew', 'translated', 'bootleg', 'demastered', 'randomizer', 'fan game'];
    if (junkWords.some((w) => titleLower.includes(w))) return true;
    return false;
  }

  // Détecte les ROM hacks / fan games qui sortent en 2020+ sur des consoles rétro
  private isRetroHack(game: any): boolean {
    if (!game.platforms || !game.first_release_date) return false;
    const releaseYear = new Date(game.first_release_date * 1000).getFullYear();
    if (releaseYear < 2020) return false; // les vieux jeux sont légitimes

    const RETRO = ['nintendo 64', 'nes', 'super nintendo', 'game boy', 'game boy color',
                   'game boy advance', 'gamecube', 'playstation 2', 'playstation 1',
                   'dreamcast', 'sega saturn', 'sega mega drive', 'atari', 'n64'];
    const MODERN = ['switch 2', 'switch', 'pc (microsoft windows)', 'playstation 4', 'playstation 5',
                    'xbox one', 'xbox series', 'ps4', 'ps5', 'windows'];

    const pNames = game.platforms.map((p: any) => p.name.toLowerCase());
    const hasRetro  = pNames.some((n: string) => RETRO.some((r) => n.includes(r)));
    const hasModern = pNames.some((n: string) => MODERN.some((m) => n.includes(m)));

    // Si sorti après 2020 exclusivement sur rétro → c'est un hack
    return hasRetro && !hasModern;
  }

  // ─── SEARCH — filtres assouplis ─────────────────────────────────────────────

  async search(query: string = '', platformIds: number[] = []) {
    const cleanQuery = (query ?? '').replace(/[^\w\s\-'àâéèêëîïôùûüçœæ]/g, '').slice(0, 100).trim();
    const lq = cleanQuery.toLowerCase().trim();
    console.log(`🔎 Recherche: "${cleanQuery}" | platforms: [${platformIds.join(',')}]`);

    // ─── Genre keyword mapping ───────────────────────────────────────────────
    const GENRE_KEYWORDS: Record<string, number> = {
      // Racing
      'course': 10, 'racing': 10, 'courses': 10, 'voiture': 10, 'kart': 10,
      // Fighting
      'combat': 4, 'fighting': 4, 'baston': 4, 'fight': 4, 'versus': 4,
      // Shooter / FPS
      'tir': 5, 'shooter': 5, 'fps': 5, 'tps': 5, 'shoot': 5,
      // RPG
      'rpg': 12, 'jeu de role': 12, 'role playing': 12, 'jrpg': 12, 'action rpg': 12,
      'open world': 12, 'monde ouvert': 12,
      // Platform
      'plateforme': 8, 'platformer': 8, 'plateformes': 8, 'platform': 8,
      // Strategy
      'strategie': 15, 'strategy': 15, 'rts': 11, 'real time strategy': 11,
      'turn based': 16, 'tour par tour': 16, 'tbs': 16,
      'tactique': 16, 'tactical': 16,
      // Sport
      'sport': 14, 'sports': 14, 'foot': 14, 'football': 14, 'basketball': 14,
      'tennis': 14, 'golf': 14,
      // Horror / Adventure
      'horreur': 19, 'horror': 19, 'survival horror': 19, 'effroi': 19,
      'aventure': 31, 'adventure': 31,
      // Indie
      'indie': 32,
      // Simulation
      'simulation': 13, 'sim': 13, 'gestion': 13, 'management': 13,
      // Hack & Slash
      'hack and slash': 25, 'hack slash': 25, 'beat em up': 25, 'beat-em-up': 25,
      'hack': 25,
      // Puzzle
      'puzzle': 9, 'reflexion': 9, 'casse tete': 9, 'casse-tete': 9,
      // Music
      'musique': 7, 'music': 7, 'rythme': 7, 'rhythm': 7,
      // Visual Novel
      'visual novel': 34, 'vn': 34, 'roman visuel': 34,
      // Arcade
      'arcade': 33,
      // Point & click
      'point and click': 2, 'point-and-click': 2, 'point click': 2,
    };

    // ─── Platform keyword mapping (raccourcis) ───────────────────────────────
    // Tier 0 = moderne (seuils hauts), Tier 1 = 7e gen, Tier 2 = 6e gen/retro, Tier 3 = très retro
    type PlatformKw = { ids: number[]; label: string; tier: 0 | 1 | 2 | 3 };
    const PLATFORM_KEYWORDS: Record<string, PlatformKw> = {
      // Nintendo Switch
      'switch':          { ids: [130, 471], label: 'Nintendo Switch',   tier: 0 },
      'nintendo switch': { ids: [130, 471], label: 'Nintendo Switch',   tier: 0 },
      'switch 2':        { ids: [471],      label: 'Nintendo Switch 2', tier: 0 },
      // PlayStation 5 / 4
      'ps5':             { ids: [167],      label: 'PS5',               tier: 0 },
      'playstation 5':   { ids: [167],      label: 'PlayStation 5',     tier: 0 },
      'ps4':             { ids: [48],       label: 'PS4',               tier: 0 },
      'playstation 4':   { ids: [48],       label: 'PlayStation 4',     tier: 0 },
      // Xbox Series / One
      'series x':        { ids: [169],      label: 'Xbox Series X',     tier: 0 },
      'xbox series':     { ids: [169],      label: 'Xbox Series',       tier: 0 },
      'xbox one':        { ids: [49],       label: 'Xbox One',          tier: 0 },
      // PC
      'pc':              { ids: [6],        label: 'PC',                tier: 0 },
      'windows':         { ids: [6],        label: 'PC Windows',        tier: 0 },
      'steam':           { ids: [6],        label: 'Steam / PC',        tier: 0 },
      // PS3 / Xbox 360
      'ps3':             { ids: [9],        label: 'PlayStation 3',     tier: 1 },
      'playstation 3':   { ids: [9],        label: 'PlayStation 3',     tier: 1 },
      'xbox 360':        { ids: [12],       label: 'Xbox 360',          tier: 1 },
      'x360':            { ids: [12],       label: 'Xbox 360',          tier: 1 },
      'wii':             { ids: [5],        label: 'Wii',               tier: 1 },
      'nintendo wii':    { ids: [5],        label: 'Wii',               tier: 1 },
      'wii u':           { ids: [41],       label: 'Wii U',             tier: 1 },
      'psp':             { ids: [38],       label: 'PSP',               tier: 1 },
      'playstation portable': { ids: [38],  label: 'PSP',               tier: 1 },
      'vita':            { ids: [46],       label: 'PS Vita',           tier: 1 },
      'ps vita':         { ids: [46],       label: 'PS Vita',           tier: 1 },
      '3ds':             { ids: [37],       label: 'Nintendo 3DS',      tier: 1 },
      'nintendo 3ds':    { ids: [37],       label: 'Nintendo 3DS',      tier: 1 },
      'new 3ds':         { ids: [37],       label: 'New 3DS',           tier: 1 },
      // PS2 / GCN / Xbox / GBA — tier 2
      'ps2':             { ids: [8],        label: 'PlayStation 2',     tier: 2 },
      'playstation 2':   { ids: [8],        label: 'PlayStation 2',     tier: 2 },
      'gamecube':        { ids: [21],       label: 'GameCube',          tier: 2 },
      'gcn':             { ids: [21],       label: 'GameCube',          tier: 2 },
      'nintendo gamecube': { ids: [21],     label: 'GameCube',          tier: 2 },
      'xbox':            { ids: [11],       label: 'Xbox (original)',    tier: 2 },
      'gba':             { ids: [24],       label: 'Game Boy Advance',  tier: 2 },
      'game boy advance':{ ids: [24],       label: 'Game Boy Advance',  tier: 2 },
      'ds':              { ids: [20],       label: 'Nintendo DS',       tier: 2 },
      'nintendo ds':     { ids: [20],       label: 'Nintendo DS',       tier: 2 },
      'nds':             { ids: [20],       label: 'Nintendo DS',       tier: 2 },
      // PS1 / N64 / Dreamcast / Saturn — tier 3
      'ps1':             { ids: [7],        label: 'PlayStation 1',     tier: 3 },
      'playstation 1':   { ids: [7],        label: 'PlayStation 1',     tier: 3 },
      'psx':             { ids: [7],        label: 'PlayStation',       tier: 3 },
      'playstation':     { ids: [7],        label: 'PlayStation',       tier: 3 },
      'n64':             { ids: [4],        label: 'Nintendo 64',       tier: 3 },
      'nintendo 64':     { ids: [4],        label: 'Nintendo 64',       tier: 3 },
      'dreamcast':       { ids: [23],       label: 'Dreamcast',         tier: 3 },
      'saturn':          { ids: [32],       label: 'Sega Saturn',       tier: 3 },
      'sega saturn':     { ids: [32],       label: 'Sega Saturn',       tier: 3 },
      'mega drive':      { ids: [29],       label: 'Mega Drive',        tier: 3 },
      'megadrive':       { ids: [29],       label: 'Mega Drive',        tier: 3 },
      'genesis':         { ids: [29],       label: 'Mega Drive / Genesis', tier: 3 },
      'snes':            { ids: [19],       label: 'Super Nintendo',    tier: 3 },
      'super nintendo':  { ids: [19],       label: 'Super Nintendo',    tier: 3 },
      'nes':             { ids: [18],       label: 'NES',               tier: 3 },
      'game boy':        { ids: [33, 22, 24], label: 'Game Boy',        tier: 3 },
      'gameboy':         { ids: [33, 22, 24], label: 'Game Boy',        tier: 3 },
      'gb':              { ids: [33],       label: 'Game Boy',          tier: 3 },
      'gbc':             { ids: [22],       label: 'Game Boy Color',    tier: 3 },
      'game gear':       { ids: [35],       label: 'Sega Game Gear',    tier: 3 },
    };

    // Seuils par tier (rating_min, count_min)
    const TIER_THRESHOLDS: Record<0|1|2|3, [number, number]> = {
      0: [75, 15],
      1: [73, 8],
      2: [70, 4],
      3: [65, 2],
    };

    const matchedGenreId = GENRE_KEYWORDS[lq];
    const matchedPlatform: PlatformKw | undefined = PLATFORM_KEYWORDS[lq];

    // ─── Helpers filtrage / dédoublonnage ────────────────────────────────────

    const ALLOWED_CATS = new Set([0, 4, 8, 9]); // main, standalone-exp, remake, remaster

    /** Retourne true si le jeu doit être exclu */
    const shouldExclude = (game: any, currentYear: number): boolean => {
      if (!game.cover || !game.first_release_date) return true;
      // category manquant = on suppose jeu principal (0) → OK
      const cat = game.category ?? 0;
      if (!ALLOWED_CATS.has(cat)) return true;          // DLC (1), Expansion (2), Port (3), Bundle (6), Standalone DLC hors liste
      if (this.isMobileOrBrowser(game)) return true;
      if (this.isJunk(game)) return true;
      if (this.isRetroHack(game)) return true;
      const releaseYear = new Date(game.first_release_date * 1000).getFullYear();
      if (releaseYear > currentYear + 3) return true;
      return false;
    };

    /**
     * Dédoublonne par nom normalisé.
     * Ne retire que les suffixes d'édition après " - " (ex: "- Remastered").
     * Préserve les sous-titres après ":" pour ne pas fusionner des jeux distincts
     * (ex: "Zelda: Breath of the Wild" ≠ "Zelda: Ocarina of Time").
     */
    const deduplicateByName = (games: any[]): any[] => {
      const EDITION_RE = /\s*[-–]\s*(remastered|definitive|complete|goty|gold|deluxe|enhanced|director'?s\s*cut|anniversary|ultimate|hd|4k|classic|legacy|special\s*edition|collector'?s)/i;
      const normName = (n: string) =>
        n.toLowerCase()
         .replace(EDITION_RE, '')       // retire les suffixes d'édition après " - "
         .replace(/[^a-z0-9 :]/g, '')  // retire ponctuation sauf ":"
         .trim();

      const best = new Map<string, any>();
      for (const g of games) {
        const key = normName(g.name || '');
        if (!best.has(key)) {
          best.set(key, g);
        } else {
          // Garde celui avec le plus de votes (= le plus connu)
          const prev = best.get(key)!;
          if ((g.total_rating_count ?? 0) > (prev.total_rating_count ?? 0)) {
            best.set(key, g);
          }
        }
      }
      return [...best.values()];
    };

    // ─── Helper : top games for a platform ──────────────────────────────────

    const platformTopGames = async (ids: number[], tier: 0|1|2|3, label: string) => {
      console.log(`🎮 Platform keyword: "${label}" (tier ${tier}) → IDs [${ids.join(',')}]`);
      const [rMin, cMin] = TIER_THRESHOLDS[tier];
      const platformFilter = ids.length === 1
        ? `platforms = ${ids[0]}`
        : `(${ids.map((id) => `platforms = ${id}`).join(' | ')})`;
      const raw = await this.igdbPost(`
        fields name, cover.url, first_release_date, category, platforms.name,
               total_rating, total_rating_count;
        where ${platformFilter} & total_rating >= ${rMin} & total_rating_count >= ${cMin}
          & involved_companies != null;
        sort total_rating_count desc;
        limit 500;
      `);
      const currentYear = new Date().getFullYear();
      // Pour les plateformes rétro on désactive les filtres modernes (isRetroHack, isMobileOrBrowser)
      const filtered = raw.filter((g: any) => {
        if (!g.cover || !g.first_release_date) return false;
        const cat = g.category ?? 0;
        if (!ALLOWED_CATS.has(cat)) return false;
        return true;
      });
      const deduped = deduplicateByName(filtered);
      const results = deduped
        .sort((a: any, b: any) => (b.total_rating_count ?? 0) - (a.total_rating_count ?? 0))
        .map(mapGameCard)
        .slice(0, 500);
      console.log(`✅ Platform search "${label}": ${raw.length} bruts → ${filtered.length} filtrés → ${results.length} après dédup`);
      return results;
    };

    // ─── Recherche par genre (keyword) ───────────────────────────────────────

    if (matchedGenreId !== undefined) {
      console.log(`🎮 Genre keyword détecté: "${cleanQuery}" → genre ID ${matchedGenreId}`);
      const [rMin, cMin] = [75, 15];
      const raw = await this.igdbPost(`
        fields name, cover.url, first_release_date, category, platforms.name,
               total_rating, total_rating_count, hypes;
        where genres = ${matchedGenreId} & total_rating >= ${rMin} & total_rating_count >= ${cMin}
          & involved_companies != null;
        sort total_rating_count desc; limit 200;
      `);

      const currentYear = new Date().getFullYear();
      const filtered = raw.filter((g: any) => !shouldExclude(g, currentYear));
      const deduped  = deduplicateByName(filtered);
      const results  = deduped
        .sort((a: any, b: any) => (b.total_rating_count ?? 0) - (a.total_rating_count ?? 0))
        .map(mapGameCard)
        .slice(0, 500);

      console.log(`✅ Genre search: ${raw.length} bruts → ${filtered.length} filtrés → ${results.length} après dédup.`);
      return results;
    }

    // ─── Recherche par plateforme (keyword) ──────────────────────────────────

    if (matchedPlatform) {
      return platformTopGames(matchedPlatform.ids, matchedPlatform.tier, matchedPlatform.label);
    }

    // ─── Recherche par plateforme (IDs passés depuis la barre de filtres) ────

    if (!cleanQuery && platformIds.length > 0) {
      // Plateforme sélectionnée sans texte → détecter le tier depuis l'ID
      const MODERN_IDS   = new Set([130, 471, 167, 48, 169, 49, 6, 14, 3]);
      const MID_IDS      = new Set([9, 12, 5, 41, 38, 46, 37]);
      const retro2_IDS   = new Set([8, 21, 11, 24, 20]);
      const tier = platformIds.every((id) => MODERN_IDS.has(id)) ? 0
                 : platformIds.every((id) => !retro2_IDS.has(id)) ? 1
                 : platformIds.every((id) => !new Set([7, 4, 23, 32, 29, 19, 18, 33, 22]).has(id)) ? 2 : 3;
      return platformTopGames(platformIds, tier as 0|1|2|3, `Filtres [${platformIds.join(',')}]`);
    }

    // ─── Recherche texte classique ────────────────────────────────────────────

    // Clause WHERE — filtre plateforme + qualité (éditeur/développeur obligatoire)
    const platformCondition = platformIds.length > 0
      ? (platformIds.length === 1
          ? `platforms = ${platformIds[0]}`
          : `(${platformIds.map((id) => `platforms = ${id}`).join(' | ')})`)
      : null;
    const whereConditions = [platformCondition, 'involved_companies != null'].filter(Boolean);
    const platformWhere = whereConditions.length > 0 ? `where ${whereConditions.join(' & ')};` : '';

    const raw = await this.igdbPost(`
      search "${cleanQuery}";
      fields name, cover.url, first_release_date, category, platforms.name,
             total_rating, total_rating_count, hypes;
      ${platformWhere}
      limit 500;
    `);

    const currentYear = new Date().getFullYear();

    const filtered = raw.filter((game: any) => {
      if (shouldExclude(game, currentYear)) return false;
      const ratingCount = game.total_rating_count || 0;
      const hypeCount   = game.hypes || 0;
      const releaseYear = new Date(game.first_release_date * 1000).getFullYear();
      // Popularité minimale (assouplie pour les jeux récents ou très attendus)
      if (ratingCount < 5 && hypeCount < 3 && releaseYear < currentYear - 1) return false;
      return true;
    });

    const deduped = deduplicateByName(filtered);

    // Tri : score = popularité × bonus de récence
    // Ex : un jeu de 2022 avec 5 000 avis score autant qu'un jeu de 2005 avec 20 000 avis
    const scoreOf = (g: any): number => {
      const count = g.total_rating_count ?? 0;
      const year  = g.first_release_date
        ? new Date(g.first_release_date * 1000).getFullYear()
        : 2000;
      const age   = currentYear - year;
      const factor = age <= 2  ? 5     // sorti il y a ≤ 2 ans
                   : age <= 5  ? 3     // sorti il y a ≤ 5 ans
                   : age <= 10 ? 1.8   // sorti il y a ≤ 10 ans
                   : age <= 18 ? 1.2   // sorti il y a ≤ 18 ans
                   :             1;    // classique ancien
      return count * factor;
    };

    deduped.sort((a: any, b: any) => scoreOf(b) - scoreOf(a));

    const results = deduped
      .map(mapGameCard)
      .slice(0, 500);

    console.log(`✅ ${raw.length} bruts → ${filtered.length} filtrés → ${deduped.length} après dédup → ${results.length} renvoyés.`);
    return results;
  }

  // ─── HOMEPAGE — sections dynamiques ────────────────────────────────────────
  // IGDB genre IDs: 12=RPG, 5=Shooter, 8=Platform, 31=Adventure, 14=Sport,
  //                 4=Fighting, 10=Racing, 25=Hack&slash, 15=Strategy, 32=Indie
  // ⚠️ Pour les champs ARRAY (genres) : genres = 12 (contains), PAS genres = (12) (AND-all)
  // ⚠️ Pour un champ scalaire (category) : category = 0 | category = 8 (OR), ou juste category = 0

  async getHomeData() {
    // Retourner depuis le cache si encore valide
    if (this.homeCache && Date.now() < this.homeCache.expiresAt) {
      console.log('🎯 Homepage depuis cache (spotlight re-shuffle)');
      return { ...this.homeCache.data, spotlight: this.pickSpotlight(this.homeCache.spotlightPool, 6) };
    }

    const now                 = Math.floor(Date.now() / 1000);
    const thirtyDaysAgo       = now - 30  * 86400;
    const oneYearAgo          = now - 365 * 86400;
    const eighteenMonthsAhead = now + 540 * 86400;

    console.log(`📅 now=${now} | -30d=${thirtyDaysAgo} | -1y=${oneYearAgo} | +18m=${eighteenMonthsAhead}`);

    const F = 'fields name, cover.url, first_release_date, category, platforms.name, total_rating, total_rating_count;';

    // ─── Stratégie de requêtes : max 2 en parallèle + 500ms de sleep ─────────
    // IGDB rate limit = 4 req/s (sliding window).
    // 2 requêtes parallèles / 500ms = 4 req/s — on reste pile dans la limite.

    // Batch 1 : Spotlight + Sorties récentes (−30 j → maintenant)
    // Pas de filtre follows/rating : un jeu qui vient de sortir a 0 des deux sur IGDB.
    // Le filtre qualité est assuré par filterRelease() côté JS (BAD_CATEGORIES, isJunk…).
    const [spotlightRaw, recentReleasesRaw] = await Promise.all([
      this.igdbPost(`
        fields name, cover.url, screenshots.url, summary, genres.name,
               first_release_date, platforms.name, total_rating, total_rating_count, follows, category;
        where screenshots != null
          & total_rating >= 74 & total_rating_count >= 8
          & first_release_date >= ${oneYearAgo} & first_release_date <= ${now}
          & involved_companies != null;
        sort follows desc; limit 30;
      `),
      this.igdbPost(`
        ${F}
        where first_release_date >= ${thirtyDaysAgo} & first_release_date <= ${now}
          & cover != null
          & (total_rating_count >= 1 | follows >= 2)
          & involved_companies != null;
        sort first_release_date asc; limit 150;
      `),
    ]);
    await this.sleep(500);

    // Batch 2 : À venir (maintenant → +18 mois) + Tendances
    // Tri par follows desc côté IGDB → on récupère les 120 jeux à venir LES PLUS SUIVIS,
    // pas les 120 premiers par date (qui seraient surtout des micro-projets obscurs).
    // Le JS re-trie ensuite par date pour l'affichage chronologique.
    const [upcomingReleasesRaw, trendingRaw] = await Promise.all([
      this.igdbPost(`
        ${F}
        where first_release_date > ${now} & first_release_date <= ${eighteenMonthsAhead}
          & cover != null & involved_companies != null;
        sort follows desc; limit 120;
      `),
      this.igdbPost(`
        fields name, cover.url, first_release_date, category, platforms.name, total_rating, total_rating_count, follows;
        where total_rating >= 74 & total_rating_count >= 8
          & first_release_date >= ${now - 180 * 86400} & first_release_date <= ${now}
          & involved_companies != null;
        sort total_rating_count desc; limit 50;
      `),
    ]);
    await this.sleep(500);

    // Timestamp 2010-01-01 — filtre les jeux trop anciens dans les sections genre
    const TS_2010 = 1262304000;

    // Batch 3 : RPG + Action
    const [rpgRaw, actionRaw] = await Promise.all([
      this.igdbPost(`
        ${F}
        where genres = 12 & total_rating >= 77 & total_rating_count >= 20
          & first_release_date >= ${TS_2010} & involved_companies != null;
        sort total_rating_count desc; limit 50;
      `),
      this.igdbPost(`
        ${F}
        where (genres = 25 | genres = 5 | genres = 4)
          & total_rating >= 78 & total_rating_count >= 25
          & first_release_date >= ${TS_2010} & involved_companies != null;
        sort total_rating_count desc; limit 50;
      `),
    ]);
    await this.sleep(500);

    // Batch 4 : Indie phares + Indie genre 32
    const [indieTopRaw, indieGenreRaw] = await Promise.all([
      this.igdbPost(`
        ${F}
        where name = ("Hollow Knight","Celeste","Hades","Stardew Valley","Terraria","Undertale","Cuphead","Dead Cells","Ori and the Blind Forest","Risk of Rain 2","Disco Elysium","Inscryption","Vampire Survivors","Dave the Diver","Spiritfarer","Tunic","Balatro","Neon White","Katana ZERO","Shovel Knight","Hotline Miami","Hyper Light Drifter","A Short Hike","Slay the Spire","Into the Breach","Papers Please","Return of the Obra Dinn","Hades II","Hollow Knight: Silksong","Cassette Beasts")
          & cover != null;
        sort total_rating_count desc; limit 30;
      `),
      this.igdbPost(`
        ${F}
        where genres = 32 & total_rating >= 76 & total_rating_count >= 15
          & first_release_date >= 1514764800 & involved_companies != null;
        sort total_rating_count desc; limit 40;
      `),
    ]);
    await this.sleep(500);

    // Batch 5 : GOTY + PvP
    const [gotyRaw, pvpRaw] = await Promise.all([
      this.igdbPost(`
        ${F}
        where total_rating >= 88 & total_rating_count >= 50
          & first_release_date >= 1420070400 & involved_companies != null;
        sort first_release_date desc; limit 50;
      `),
      this.igdbPost(`
        ${F}
        where name = ("Counter-Strike 2","Valorant","League of Legends","Dota 2","Overwatch 2","Fortnite","Apex Legends","Rocket League","Rainbow Six Siege","Hearthstone","PUBG: Battlegrounds","Clash Royale","Teamfight Tactics","Marvel Rivals","Street Fighter 6","Tekken 8","Mortal Kombat 1","Brawlhalla","MultiVersus","Deadlock","Overwatch","StarCraft II")
          & cover != null;
        sort total_rating_count desc; limit 25;
      `),
    ]);
    await this.sleep(500);

    // Batch 6 : F2P + Jeux très attendus (hypes IGDB — annonces majeures sans date confirmée)
    // `hypes` = nombre de wishlists IGDB avant sortie. Signal fiable pour GTA VI, Silksong, etc.
    // On exclut les jeux déjà couverts par les queries dated (date dans les 18 prochains mois)
    // → seuls restent les TBA / date très lointaine / annonces sans date.
    const FH = 'fields name, cover.url, first_release_date, category, platforms.name, total_rating, total_rating_count, hypes, follows;';
    const [freeToPlayRaw, hypedRaw] = await Promise.all([
      this.igdbPost(`
        ${F}
        where name = ("Warframe","Genshin Impact","Destiny 2","Team Fortress 2","Path of Exile","Path of Exile 2","Fall Guys","World of Tanks","War Thunder","Honkai: Star Rail","Zenless Zone Zero","The First Descendant","Halo Infinite","Brawlhalla","Marvel Rivals","Paladins","Enlisted","Legends of Runeterra","Naraka: Bladepoint","Splitgate","Dauntless","Crossout","Planetside 2","Smite","Neverwinter")
          & cover != null;
        sort total_rating_count desc; limit 25;
      `),
      this.igdbPost(`
        ${FH}
        where hypes >= 2 & cover != null & involved_companies != null;
        sort hypes desc; limit 60;
      `),
    ]);
    await this.sleep(500);

    // ─── Sections rétro — listes curées par l'utilisateur (best-sellers/iconiques) ──
    // ~30 titres par console, regroupés par marque
    // Le frontend slot chaque jeu dans sa sous-section console via les platform names
    const RETRO = {
      wiiU: ['Mario Kart 8','Super Mario 3D World','Super Smash Bros. for Wii U','Splatoon','New Super Mario Bros. U','Super Mario Maker','The Legend of Zelda: Breath of the Wild','Nintendo Land','Captain Toad: Treasure Tracker','Pikmin 3','Donkey Kong Country: Tropical Freeze','Bayonetta 2','Xenoblade Chronicles X','Yoshi\'s Woolly World','The Legend of Zelda: The Wind Waker HD','The Legend of Zelda: Twilight Princess HD','Hyrule Warriors','Pokkén Tournament','Paper Mario: Color Splash','The Wonderful 101','Rayman Legends','ZombiU','Monster Hunter 3 Ultimate','Tokyo Mirage Sessions ♯FE','Star Fox Zero','New Super Luigi U','Wii Party U','Mario Tennis: Ultra Smash','Animal Crossing: amiibo Festival','Sonic Lost World'],
      wii: ['Wii Sports','Mario Kart Wii','Wii Sports Resort','New Super Mario Bros. Wii','Wii Play','Super Smash Bros. Brawl','Super Mario Galaxy','Super Mario Galaxy 2','Wii Fit','Wii Fit Plus','The Legend of Zelda: Twilight Princess','The Legend of Zelda: Skyward Sword','Animal Crossing: City Folk','Just Dance 2','Just Dance 3','Donkey Kong Country Returns','Mario Party 8','Mario Party 9','Xenoblade Chronicles','Metroid Prime 3: Corruption','Metroid Prime Trilogy','Super Paper Mario','Sonic Colors','Epic Mickey','Rayman Origins','Resident Evil 4','Red Steel','No More Heroes','MadWorld','Punch-Out!!'],
      gameCube: ['Super Smash Bros. Melee','Mario Kart: Double Dash!!','Super Mario Sunshine','The Legend of Zelda: The Wind Waker','Luigi\'s Mansion','Animal Crossing','Metroid Prime','Metroid Prime 2: Echoes','Paper Mario: The Thousand-Year Door','Star Fox Adventures','Resident Evil 4','Resident Evil','Pikmin','Pikmin 2','F-Zero GX','Sonic Adventure 2: Battle','Super Monkey Ball','Super Monkey Ball 2','Tales of Symphonia','Mario Party 4','Mario Party 5','Fire Emblem: Path of Radiance','Baten Kaitos: Eternal Wings and the Lost Ocean','The Legend of Zelda: Twilight Princess','Viewtiful Joe','Soulcalibur II','Eternal Darkness: Sanity\'s Requiem','Metal Gear Solid: The Twin Snakes','Beyond Good & Evil','Mario Golf: Toadstool Tour'],
      n64: ['Super Mario 64','Mario Kart 64','GoldenEye 007','The Legend of Zelda: Ocarina of Time','Super Smash Bros.','Diddy Kong Racing','Pokémon Stadium','Donkey Kong 64','The Legend of Zelda: Majora\'s Mask','Star Fox 64','Banjo-Kazooie','Banjo-Tooie','Pokémon Snap','Perfect Dark','Mario Party','Mario Party 2','Mario Party 3','Paper Mario','Wave Race 64','1080° Snowboarding','Yoshi\'s Story','F-Zero X','Conker\'s Bad Fur Day','Turok: Dinosaur Hunter','Turok 2: Seeds of Evil','Star Wars: Rogue Squadron','Star Wars Episode I: Racer','Resident Evil 2','Doom 64','Blast Corps'],
      snes: ['Super Mario World','Super Mario All-Stars','Donkey Kong Country','Donkey Kong Country 2: Diddy\'s Kong Quest','Super Mario Kart','Street Fighter II','The Legend of Zelda: A Link to the Past','Star Fox','Chrono Trigger','Final Fantasy VI','Secret of Mana','Super Metroid','Super Mario RPG: Legend of the Seven Stars','EarthBound','Mega Man X','Super Castlevania IV','F-Zero','Super Punch-Out!!','Super Mario World 2: Yoshi\'s Island','Donkey Kong Country 3: Dixie Kong\'s Double Trouble!','Killer Instinct','Mortal Kombat II','Super Ghouls \'n Ghosts','Contra III: The Alien Wars','Illusion of Gaia','Secret of Evermore','Terranigma','Teenage Mutant Ninja Turtles IV: Turtles in Time','ActRaiser','Pilotwings'],
      nes: ['Super Mario Bros.','Super Mario Bros. 3','The Legend of Zelda','Tetris','Dr. Mario','Zelda II: The Adventure of Link','Teenage Mutant Ninja Turtles','Excitebike','Punch-Out!!','Super Mario Bros. 2','Mega Man 2','Mega Man 3','Castlevania','Castlevania III: Dracula\'s Curse','Metroid','Final Fantasy','Dragon Quest','Contra','Duck Hunt','Kirby\'s Adventure','Ninja Gaiden','Double Dragon','Bubble Bobble','Gradius','Ice Climber','Kid Icarus','River City Ransom','Battletoads','Blaster Master','DuckTales'],
      n3ds: ['Mario Kart 7','Pokémon X','Pokémon Y','Pokémon Sun','Pokémon Moon','Pokémon Omega Ruby','Pokémon Alpha Sapphire','New Super Mario Bros. 2','Super Mario 3D Land','Super Smash Bros. for Nintendo 3DS','Animal Crossing: New Leaf','Luigi\'s Mansion: Dark Moon','The Legend of Zelda: Ocarina of Time 3D','Fire Emblem: Awakening','Fire Emblem Fates','Monster Hunter 4 Ultimate','Monster Hunter Generations','The Legend of Zelda: A Link Between Worlds','Bravely Default','The Legend of Zelda: Majora\'s Mask 3D','Xenoblade Chronicles 3D','Kid Icarus: Uprising','Donkey Kong Country Returns 3D','Mario & Luigi: Dream Team','Mario Party: Island Tour','Tomodachi Life','Yo-kai Watch','Phoenix Wright: Ace Attorney','Shin Megami Tensei IV','Etrian Odyssey IV','Resident Evil: Revelations','Fantasy Life','Professor Layton and the Miracle Mask','Professor Layton vs. Phoenix Wright: Ace Attorney'],
      ds: ['New Super Mario Bros.','Nintendogs','Mario Kart DS','Brain Age: Train Your Brain in Minutes a Day!','Pokémon Diamond Version','Pokémon Pearl Version','Pokémon Black Version','Pokémon White Version','Pokémon HeartGold Version','Pokémon SoulSilver Version','Animal Crossing: Wild World','Super Mario 64 DS','Mario Party DS','The Legend of Zelda: Phantom Hourglass','The Legend of Zelda: Spirit Tracks','Pokémon Platinum Version','Dragon Quest IX: Sentinels of the Starry Skies','Chrono Trigger','Grand Theft Auto: Chinatown Wars','Castlevania: Dawn of Sorrow','Mario & Luigi: Bowser\'s Inside Story','Professor Layton and the Curious Village','Phoenix Wright: Ace Attorney','Elite Beat Agents','The World Ends with You','Advance Wars: Dual Strike','Fire Emblem: Shadow Dragon','Kingdom Hearts 358/2 Days','Metroid Prime Hunters','Rhythm Heaven','Kirby Super Star Ultra','Scribblenauts','Golden Sun: Dark Dawn'],
      gba: ['Pokémon Ruby','Pokémon Sapphire','Pokémon FireRed','Pokémon LeafGreen','Pokémon Emerald','Super Mario Advance','Super Mario World: Super Mario Advance 2','Mario Kart: Super Circuit','Super Mario Advance 4: Super Mario Bros. 3','Mario & Luigi: Superstar Saga','The Legend of Zelda: The Minish Cap','The Legend of Zelda: A Link to the Past','Metroid Fusion','Metroid: Zero Mission','Fire Emblem','Fire Emblem: The Sacred Stones','Advance Wars','Advance Wars 2: Black Hole Rising','Castlevania: Aria of Sorrow','Golden Sun','Golden Sun: The Lost Age','Final Fantasy Tactics Advance','Kingdom Hearts: Chain of Memories','WarioWare, Inc.: Mega Microgames!','Sonic Advance','Sonic Advance 2','Mega Man Battle Network','Mega Man Zero','Donkey Kong Country','Mother 3','Boktai: The Sun Is in Your Hand'],
      gbc: ['Pokémon Gold','Pokémon Silver','Pokémon Crystal','The Legend of Zelda: Link\'s Awakening DX','The Legend of Zelda: Oracle of Ages','The Legend of Zelda: Oracle of Seasons','Super Mario Bros. Deluxe','Pokémon Pinball','Wario Land 3','Tetris DX','Donkey Kong Country','Mario Golf','Mario Tennis','Dragon Warrior Monsters','Metal Gear Solid','Shantae','Harvest Moon GBC','Game & Watch Gallery 3','Rayman','R-Type DX','Bionic Commando: Elite Forces','Lufia: The Legend Returns','Bomberman Max','Crystalis','Survival Kids','Magi Nation','Pokémon Trading Card Game','Street Fighter Alpha','Resident Evil Gaiden','Wario Land II'],
      gb: ['Tetris','Pokémon Red','Pokémon Blue','Pokémon Yellow','Super Mario Land','Super Mario Land 2: 6 Golden Coins','The Legend of Zelda: Link\'s Awakening','Kirby\'s Dream Land','Kirby\'s Dream Land 2','Donkey Kong','Dr. Mario','Wario Land: Super Mario Land 3','Metroid II: Return of Samus','Mega Man: Dr. Wily\'s Revenge','Castlevania: The Adventure','Final Fantasy Adventure','Gargoyle\'s Quest','Kid Dracula','DuckTales','Contra: The Alien Wars','Nemesis','Bionic Commando','Battletoads','Double Dragon','Batman: The Video Game','Teenage Mutant Ninja Turtles: Fall of the Foot Clan','Donkey Kong Land','Game & Watch Gallery','Tennis','Balloon Kid'],
      ps3: ['Grand Theft Auto V','Gran Turismo 5','The Last of Us','Uncharted 2: Among Thieves','Uncharted 3: Drake\'s Deception','God of War III','Metal Gear Solid 4: Guns of the Patriots','Red Dead Redemption','Call of Duty: Black Ops II','Call of Duty: Modern Warfare 2','The Elder Scrolls V: Skyrim','Batman: Arkham City','Batman: Arkham Asylum','BioShock','BioShock Infinite','Mass Effect 2','Assassin\'s Creed II','Assassin\'s Creed IV: Black Flag','Dark Souls','Demon\'s Souls','Heavy Rain','Journey','LittleBigPlanet','LittleBigPlanet 2','Fallout 3','Fallout: New Vegas','Persona 5','inFamous','Resistance: Fall of Man','Killzone 2'],
      ps2: ['Grand Theft Auto: San Andreas','Grand Theft Auto: Vice City','Grand Theft Auto III','Gran Turismo 3: A-Spec','Gran Turismo 4','Final Fantasy X','Final Fantasy XII','Metal Gear Solid 2: Sons of Liberty','Metal Gear Solid 3: Snake Eater','God of War','God of War II','Kingdom Hearts','Kingdom Hearts II','Shadow of the Colossus','Ico','Resident Evil 4','Silent Hill 2','Okami','Bully','Dragon Quest VIII: Journey of the Cursed King','Persona 4','Persona 3','Devil May Cry','Devil May Cry 3: Dante\'s Awakening','Jak and Daxter: The Precursor Legacy','Ratchet & Clank','Sly Cooper and the Thievius Raccoonus','Need for Speed: Underground 2','Burnout 3: Takedown','Tekken 5'],
      ps1: ['Gran Turismo','Final Fantasy VII','Final Fantasy VIII','Final Fantasy IX','Metal Gear Solid','Crash Bandicoot','Crash Bandicoot 2: Cortex Strikes Back','Crash Bandicoot 3: Warped','Crash Team Racing','Tekken 3','Resident Evil','Resident Evil 2','Resident Evil 3: Nemesis','Tomb Raider','Tomb Raider II','Castlevania: Symphony of the Night','Silent Hill','Spyro the Dragon','Spyro 2: Ripto\'s Rage!','Tony Hawk\'s Pro Skater 2','Chrono Cross','Suikoden II','Xenogears','Vagrant Story','Parasite Eve','Dino Crisis','Driver','Twisted Metal 2','Syphon Filter','Legacy of Kain: Soul Reaver'],
      psVita: ['Persona 4 Golden','Uncharted: Golden Abyss','Gravity Rush','Killzone: Mercenary','Tearaway','LittleBigPlanet PS Vita','Freedom Wars','Soul Sacrifice','Danganronpa: Trigger Happy Havoc','Danganronpa 2: Goodbye Despair','Steins;Gate','Zero Escape: Virtue\'s Last Reward','Final Fantasy X/X-2 HD Remaster','Minecraft','Muramasa Rebirth','Dragon\'s Crown','OlliOlli','Guacamelee!','Spelunky','Hotline Miami','Rayman Origins','Rayman Legends','Lumines: Electronic Symphony','WipEout 2048','Velocity 2X','Ys VIII: Lacrimosa of Dana','Toukiden: Kiwami','Severed','Tales of Hearts R','Rogue Legacy'],
      psp: ['Grand Theft Auto: Liberty City Stories','Grand Theft Auto: Vice City Stories','Monster Hunter Freedom Unite','Monster Hunter Portable 3rd','God of War: Chains of Olympus','God of War: Ghost of Sparta','Crisis Core: Final Fantasy VII','Final Fantasy Tactics: The War of the Lions','Metal Gear Solid: Peace Walker','Persona 3 Portable','Kingdom Hearts: Birth by Sleep','Lumines','Patapon','Patapon 2','LocoRoco','LocoRoco 2','Dissidia Final Fantasy','Tekken: Dark Resurrection','Daxter','Ratchet & Clank: Size Matters','Valkyria Chronicles II','Jeanne d\'Arc','Tactics Ogre: Let Us Cling Together','Burnout Legends','Ridge Racer','Wipeout Pure','Castlevania: The Dracula X Chronicles','Syphon Filter: Dark Mirror','Midnight Club 3: DUB Edition','Resistance: Retribution'],
      x360: ['Kinect Adventures!','Grand Theft Auto V','Call of Duty: Black Ops','Call of Duty: Modern Warfare 3','Halo 3','Halo 4','Halo: Reach','The Elder Scrolls V: Skyrim','Gears of War','Gears of War 2','Gears of War 3','Mass Effect','Mass Effect 2','Mass Effect 3','BioShock','Red Dead Redemption','Fallout 3','Fallout: New Vegas','Batman: Arkham City','The Elder Scrolls IV: Oblivion','Left 4 Dead 2','Portal 2','Forza Motorsport 3','Forza Motorsport 4','Fable II','Alan Wake','Dead Space','Borderlands 2','Crackdown','Castle Crashers'],
      xbox: ['Halo 2','Halo: Combat Evolved','Tom Clancy\'s Splinter Cell','Tom Clancy\'s Splinter Cell: Chaos Theory','Fable','Star Wars: Knights of the Old Republic','Project Gotham Racing','Project Gotham Racing 2','Ninja Gaiden Black','Forza Motorsport','The Elder Scrolls III: Morrowind','Jade Empire','Jet Set Radio Future','Panzer Dragoon Orta','Crimson Skies: High Road to Revenge','Dead or Alive 3','MechAssault','Shenmue II','Conker: Live & Reloaded','Doom 3','Half-Life 2','Grand Theft Auto: San Andreas','Burnout 3: Takedown','Beyond Good & Evil','Psychonauts','Mercenaries','The Chronicles of Riddick: Escape from Butcher Bay','Oddworld: Stranger\'s Wrath','Phantom Dust','SSX Tricky'],
      dreamcast: ['Sonic Adventure','Sonic Adventure 2','Crazy Taxi','Shenmue','Shenmue II','Phantasy Star Online','Soulcalibur','Jet Set Radio','Marvel vs. Capcom 2: New Age of Heroes','Skies of Arcadia','Resident Evil – Code: Veronica','Power Stone','Power Stone 2','Space Channel 5','Ikaruga','Grandia II','Dead or Alive 2','ChuChu Rocket!','Rez','Virtua Tennis','Virtua Tennis 2','Samba de Amigo','The Typing of the Dead','Street Fighter III: 3rd Strike','Seaman','Toy Commander','Rayman 2: The Great Escape','Dynamite Cop!','NFL 2K1','Metropolis Street Racer'],
      saturn: ['Virtua Fighter 2','Sega Rally Championship','NiGHTS into Dreams...','Panzer Dragoon','Panzer Dragoon II Zwei','Panzer Dragoon Saga','Shining Force III','Virtua Cop','Virtua Cop 2','Daytona USA','Guardian Heroes','Radiant Silvergun','Burning Rangers','Dragon Force','Grandia','Saturn Bomberman','X-Men vs. Street Fighter','Marvel Super Heroes vs. Street Fighter','Fighters Megamix','Street Fighter Alpha 2','Street Fighter Alpha 3','The King of Fighters \'97','Tomb Raider','Resident Evil','Duke Nukem 3D','Shining the Holy Ark','Albert Odyssey: Legend of Eldean','Astal','Bug!','Sonic Jam'],
      megaDrive: ['Sonic the Hedgehog','Sonic the Hedgehog 2','Sonic the Hedgehog 3','Sonic & Knuckles','Streets of Rage 2','Streets of Rage 3','Golden Axe','Golden Axe II','Altered Beast','Earthworm Jim','Mortal Kombat II','Street Fighter II: Special Champion Edition','Gunstar Heroes','Shinobi III: Return of the Ninja Master','The Revenge of Shinobi','Phantasy Star IV: The End of the Millennium','Comix Zone','Vectorman','Ecco the Dolphin','Aladdin','The Lion King','Contra: Hard Corps','Castlevania: Bloodlines','Shining Force','Shining Force II','ToeJam & Earl','Beyond Oasis','Ristar','Road Rash II','NHL \'94'],
      arcade: ['Pac-Man','Ms. Pac-Man','Space Invaders','Donkey Kong','Street Fighter II','Mortal Kombat','Mortal Kombat II','The Simpsons Arcade Game','Teenage Mutant Ninja Turtles: Turtles in Time','X-Men','Metal Slug','Metal Slug 3','Galaga','Asteroids','Centipede','Defender','Dig Dug','Frogger','Golden Axe','OutRun','Daytona USA','Time Crisis','The House of the Dead','Dance Dance Revolution','Crazy Taxi','Tekken 3','Virtua Fighter','Double Dragon','Bubble Bobble','NBA Jam'],
      pcRetro: ['Myst','DOOM','Doom II','Quake','Quake II','Half-Life','StarCraft','Warcraft: Orcs & Humans','Warcraft II: Tides of Darkness','Diablo','Diablo II','Age of Empires','Age of Empires II: The Age of Kings','Sid Meier\'s Civilization','Sid Meier\'s Civilization II','SimCity 2000','The Sims','Monkey Island 2: LeChuck\'s Revenge','The Secret of Monkey Island','Grim Fandango','Fallout','Fallout 2','Baldur\'s Gate','Deus Ex','System Shock 2','Command & Conquer','Tomb Raider','Wolfenstein 3D','Prince of Persia','Lemmings'],
      atari: ['Pac-Man','Pitfall!','Missile Command','Asteroids','Space Invaders','Defender','Yars\' Revenge','Adventure','Frogger','Demon Attack','E.T. the Extra-Terrestrial','Combat','Breakout','Centipede','River Raid','Kaboom!','Berzerk','Q*bert','Vanguard','Pole Position','Jungle Hunt','Moon Patrol','Joust','Mario Bros.','Donkey Kong','Dig Dug','Warlords','Haunted House','Enduro','Keystone Kapers'],
    };

    const namesQuery = (names: readonly string[]) =>
      [...new Set(names)].map((n) => `"${n.replace(/"/g, '\\"')}"`).join(',');

    // Retro — 5 batches de 2 requêtes, 500ms entre chaque
    // Les requêtes retro sont name-based (pas de filtre date) → robustes au rate-limit

    // Batch 7 : Nintendo salon A + B
    const [retroNinSalon1Raw, retroNinSalon2Raw] = await Promise.all([
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.wiiU, ...RETRO.wii, ...RETRO.gameCube])}) & cover != null; sort total_rating_count desc; limit 250;`),
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.n64, ...RETRO.snes, ...RETRO.nes])}) & cover != null; sort total_rating_count desc; limit 250;`),
    ]);
    await this.sleep(500);

    // Batch 8 : Nintendo portable A + B
    const [retroNinPort1Raw, retroNinPort2Raw] = await Promise.all([
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.n3ds, ...RETRO.ds, ...RETRO.gba])}) & cover != null; sort total_rating_count desc; limit 250;`),
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.gbc, ...RETRO.gb])}) & cover != null; sort total_rating_count desc; limit 200;`),
    ]);
    await this.sleep(500);

    // Batch 9 : PlayStation salon + portable
    const [retroPsSalonRaw, retroPsPortRaw] = await Promise.all([
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.ps3, ...RETRO.ps2, ...RETRO.ps1])}) & cover != null; sort total_rating_count desc; limit 250;`),
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.psVita, ...RETRO.psp])}) & cover != null; sort total_rating_count desc; limit 200;`),
    ]);
    await this.sleep(500);

    // Batch 10 : Xbox + Sega
    const [retroXboxRaw, retroSegaRaw] = await Promise.all([
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.x360, ...RETRO.xbox])}) & cover != null; sort total_rating_count desc; limit 200;`),
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.dreamcast, ...RETRO.saturn, ...RETRO.megaDrive])}) & cover != null; sort total_rating_count desc; limit 250;`),
    ]);
    await this.sleep(500);

    // Batch 11 : Other (arcade + PC rétro + Atari)
    const [retroOtherRaw] = await Promise.all([
      this.igdbPost(`${F} where name = (${namesQuery([...RETRO.arcade, ...RETRO.pcRetro, ...RETRO.atari])}) & cover != null; sort total_rating_count desc; limit 250;`),
    ]);

    const retroNintendoRaw    = [...retroNinSalon1Raw, ...retroNinSalon2Raw, ...retroNinPort1Raw, ...retroNinPort2Raw];
    const retroPlaystationRaw = [...retroPsSalonRaw, ...retroPsPortRaw];

    console.log(`📦 Raw IGDB: spotlight=${spotlightRaw.length} | recent=${recentReleasesRaw.length} | upcoming=${upcomingReleasesRaw.length} | hyped=${hypedRaw.length} | trending=${trendingRaw.length} | rpg=${rpgRaw.length} | action=${actionRaw.length} | indieTop=${indieTopRaw.length}+genre=${indieGenreRaw.length} | goty=${gotyRaw.length} | pvp=${pvpRaw.length} | ftp=${freeToPlayRaw.length} | retro: nin=${retroNintendoRaw.length} ps=${retroPlaystationRaw.length} xbox=${retroXboxRaw.length} sega=${retroSegaRaw.length} other=${retroOtherRaw.length}`);

    // Catégories IGDB : 0=main, 2=expansion, 4=standalone_exp, 8=remake, 9=remaster, 10=expanded
    // On exclut les DLC (1), bundles (3), mods (5), épisodes (6), saisons (7),
    // mais AUSSI les expansions (2) et remasters (9) pour les sections genre (sinon FF XIV Shadowbringers etc.)
    // Cat 11=port/version (entrée IGDB pour une plateforme spécifique avec date différente)
    // exclu pour bloquer les leaks (ex. Shapez 2 v2026 alors que sortie main 2024)
    const BAD_CATEGORIES     = new Set([1, 2, 3, 5, 6, 7, 10, 11, 12, 13, 14]);
    const BAD_GENRE_CATS     = new Set([1, 2, 3, 5, 6, 7, 9, 10, 11, 12, 13, 14]); // genre sections : exclut aussi remasters

    // ─── Scorers ───────────────────────────────────────────────────────────────
    // scoreRaw : sections genre (RPG/action/indie) — récence DOMINANTE.
    //   Un bon jeu de l'année écrase un classique très bien noté.
    // scoreTimeless : GOTY/chefs-d'œuvre — pas de récence, pure qualité × notoriété.
    const currentYear = new Date().getFullYear();
    const scoreRaw = (g: any): number => {
      const rating  = g.total_rating       ?? 70;
      const count   = g.total_rating_count ?? 1;
      const year    = g.first_release_date ? new Date(g.first_release_date * 1000).getFullYear() : 2000;
      const age     = currentYear - year;
      // Récence DOMINANTE : ratio 48× entre cette année (12×) et > 15 ans (0.25×).
      // Le rating est un multiplicateur (50→95 = ratio 1.9×) donc nettement moins fort.
      const recency = age <= 1 ? 12.0 : age <= 2 ? 7.0 : age <= 4 ? 3.5 : age <= 8 ? 1.6 : age <= 15 ? 0.7 : 0.25;
      return rating * Math.log10(count + 1) * recency;
    };
    const scoreTimeless = (g: any): number => {
      const rating = g.total_rating       ?? 70;
      const count  = g.total_rating_count ?? 1;
      return rating * Math.log10(count + 1);
    };

    // clean : sections non-scorées (préserve l'ordre de l'API)
    const clean = (raw: any[]) =>
      raw
        .filter((g) => {
          if (BAD_CATEGORIES.has(g.category)) return false;
          return !this.isMobileOrBrowser(g) && !this.isJunk(g) && !this.isRetroHack(g) && g.cover;
        })
        .map(mapGameCard)
        .slice(0, 50);

    // ─── cleanReleases : fusionne sorties récentes + à venir en timeline chronologique ──
    // Filtre assoupli pour les sorties : on laisse passer les jeux sans plateforme connue
    // (IGDB met souvent du temps à renseigner les plateformes sur les nouvelles sorties).
    const isMobileOnly = (g: any): boolean => {
      if (!g.platforms) return false; // pas d'info plateforme → on laisse passer
      const pNames = g.platforms.map((p: any) => p.name.toLowerCase());
      if (pNames.some((n: string) => n.includes('browser'))) return true;
      return pNames.every((n: string) => n.includes('android') || n.includes('ios') || n.includes('mobile'));
    };
    const filterRelease = (g: any) =>
      !BAD_CATEGORIES.has(g.category) &&
      !this.isJunk(g) &&
      !this.isRetroHack(g) &&
      !isMobileOnly(g) &&
      g.cover;

    const cleanReleases = (recentRaw: any[], futureRaw: any[], hypedTbaRaw: any[]) => {
      // ── 1. Sorties récentes : chronologique asc (oldest → newest = vers aujourd'hui) ──
      const recent = recentRaw
        .filter(filterRelease)
        .sort((a, b) => (a.first_release_date ?? 0) - (b.first_release_date ?? 0))
        .map(mapGameCard)
        .slice(0, 40);

      // ── 2. Prochaines sorties : chronologique asc (soonest → farthest) ──
      const seenIds = new Set(recent.map((g) => g.id));
      const future  = futureRaw
        .filter((g) => filterRelease(g) && !seenIds.has(g.id))
        .sort((a, b) => (a.first_release_date ?? 0) - (b.first_release_date ?? 0))
        .map(mapGameCard)
        .slice(0, 60);

      // ── 3. Très attendus sans date confirmée (TBA) : triés par hypes desc ──
      // Garde uniquement les vrais TBA : pas de date ou date au-delà des 18 mois déjà couverts.
      // Les jeux avec une date proche apparaissent déjà dans recent/future (dédupliqués).
      const allSeenIds = new Set([...recent, ...future].map((g) => g.id));
      const hypedTba = hypedTbaRaw
        .filter((g) => filterRelease(g) && !allSeenIds.has(g.id))
        .filter((g) => !g.first_release_date || g.first_release_date > eighteenMonthsAhead)
        .sort((a, b) => (b.hypes ?? b.follows ?? 0) - (a.hypes ?? a.follows ?? 0))
        .map((g) => ({ ...mapGameCard(g), isTba: true }))
        .slice(0, 25);

      // Timeline finale : passé → futur daté → très attendus TBA
      return [...recent, ...future, ...hypedTba];
    };

    // cleanScored : sections genre — trie par score (récence dominante)
    const cleanScored = (raw: any[]) =>
      raw
        .filter((g) => {
          if (BAD_GENRE_CATS.has(g.category)) return false;
          return !this.isMobileOrBrowser(g) && !this.isJunk(g) && !this.isRetroHack(g) && g.cover;
        })
        .sort((a: any, b: any) => scoreRaw(b) - scoreRaw(a))
        .map(mapGameCard)
        .slice(0, 50);

    // cleanTimeless : GOTY — trie par qualité pure, sans pénalité d'âge
    const cleanTimeless = (raw: any[]) =>
      raw
        .filter((g) => {
          if (BAD_GENRE_CATS.has(g.category)) return false;
          return !this.isMobileOrBrowser(g) && !this.isJunk(g) && !this.isRetroHack(g) && g.cover;
        })
        .sort((a: any, b: any) => scoreTimeless(b) - scoreTimeless(a))
        .map(mapGameCard)
        .slice(0, 50);

    // Pool de candidats spotlight (jusqu'à 30) — on en pioche 6 aléatoirement
    // pondéré (hype × récence × note) à chaque requête pour dynamiser la home.
    const spotlightPool = spotlightRaw
      .filter((g: any) => !this.isMobileOrBrowser(g) && !this.isJunk(g) && !this.isRetroHack(g) && g.cover && g.screenshots?.length)
      .slice(0, 30)
      .map((g: any) => ({
        id: g.id,
        name: g.name,
        coverUrl: fixUrl(g.cover?.url, 't_cover_big'),
        screenshotUrl: fixUrl(g.screenshots?.[0]?.url, 't_screenshot_huge'),
        summary: g.summary || null,
        genres: g.genres?.map((genre: any) => genre.name) || [],
        platforms: g.platforms?.map((p: any) => p.name).join(', ') || 'Multi',
        releaseYear: g.first_release_date ? new Date(g.first_release_date * 1000).getFullYear() : null,
        totalRating: g.total_rating ? Math.round(g.total_rating) : null,
        follows: g.follows ?? 0,
      }));
    const spotlight = this.pickSpotlight(spotlightPool, 6);

    // Pour PvP/F2P : filtre allégé — on retire isMobileOrBrowser et isRetroHack
    // car des jeux comme Clash Royale ou anciens CS sont légitimes dans ces sections
    const cleanPvp = (raw: any[]) =>
      raw
        .filter((g) => !BAD_CATEGORIES.has(g.category) && !this.isJunk(g) && g.cover)
        .map(mapGameCard)
        .slice(0, 20);

    // Fusion indie : noms hardcodés en tête, genre 32 en complément (dédupliqués par ID)
    const indieIds = new Set<number>(indieTopRaw.map((g: any) => g.id));
    const indieMerged = [
      ...indieTopRaw,
      ...indieGenreRaw.filter((g: any) => !indieIds.has(g.id)),
    ];

    // ─── TENDANCES — top jeux de l'année, triés par score note × log(reviews) × récence ──
    // `follows` remplace `hypes` (stable après sortie, pas seulement pre-release)
    // Tendance = récent ET AAA. Récence très forte, follows = signal mainstream.
    const trendingScore = (g: any): number => {
      const rating  = g.total_rating       ?? 70;
      const count   = g.total_rating_count ?? 1;
      const follows = g.follows            ?? 0;
      const year    = g.first_release_date ? new Date(g.first_release_date * 1000).getFullYear() : 2000;
      const age     = currentYear - year;
      const recency = age <= 1 ? 6.0 : age <= 2 ? 3.5 : age <= 3 ? 1.8 : 0.5;
      return rating * Math.log10(count + 1) * recency + follows * 0.8;
    };
    const trendingMapped = trendingRaw
      .filter((g) => !BAD_CATEGORIES.has(g.category) && !this.isMobileOrBrowser(g) && !this.isJunk(g) && !this.isRetroHack(g) && g.cover)
      .sort((a, b) => trendingScore(b) - trendingScore(a))
      .map(mapGameCard)
      .slice(0, 30);

    // Sections genre : tri par score (note × log_reviews × recency) au lieu de popularité brute
    const rpgMapped    = cleanScored(rpgRaw);
    const actionMapped = cleanScored(actionRaw);
    const indieMapped  = cleanScored(indieMerged);
    const gotyMapped   = cleanTimeless(gotyRaw);

    // PvP et F2P : filtre allégé (pas isMobileOrBrowser/isRetroHack) — Clash Royale, CS GO légitimes
    const pvpMapped  = cleanPvp(pvpRaw);
    const ftpMapped  = cleanPvp(freeToPlayRaw);

    // ─── Mapping nom de jeu → console d'origine ─────────────────────────────
    // Source de vérité = listes RETRO. Ordre = du plus ANCIEN au plus récent : pour un
    // jeu présent dans plusieurs listes (ex. Phoenix Wright DS+3DS, Tetris NES+GB),
    // la console d'origine la plus ancienne gagne (= sortie native).
    const buildNameMap = (pairs: Array<[string, readonly string[]]>): Record<string, string> => {
      const m: Record<string, string> = {};
      for (const [label, names] of pairs) {
        for (const n of names) {
          const k = n.toLowerCase();
          if (!m[k]) m[k] = label;
        }
      }
      return m;
    };

    // Nintendo : du plus ancien au plus récent
    const NIN_NAME_TO_LABEL = buildNameMap([
      ['NES',                   RETRO.nes],
      ['Game Boy / Color',      [...RETRO.gb, ...RETRO.gbc]],
      ['Super Nintendo (SNES)', RETRO.snes],
      ['Nintendo 64',           RETRO.n64],
      ['Game Boy Advance',      RETRO.gba],
      ['GameCube',              RETRO.gameCube],
      ['Nintendo DS',           RETRO.ds],
      ['Wii',                   RETRO.wii],
      ['Nintendo 3DS',          RETRO.n3ds],
      ['Wii U',                 RETRO.wiiU],
    ]);

    const PS_NAME_TO_LABEL = buildNameMap([
      ['PlayStation 1',         RETRO.ps1],
      ['PlayStation 2',         RETRO.ps2],
      ['PSP',                   RETRO.psp],
      ['PlayStation 3',         RETRO.ps3],
      ['PS Vita',               RETRO.psVita],
    ]);

    const XBOX_NAME_TO_LABEL = buildNameMap([
      ['Xbox',     RETRO.xbox],
      ['Xbox 360', RETRO.x360],
    ]);

    const SEGA_NAME_TO_LABEL = buildNameMap([
      ['Mega Drive / Genesis', RETRO.megaDrive],
      ['Saturn',               RETRO.saturn],
      ['Dreamcast',            RETRO.dreamcast],
    ]);

    const OTHER_NAME_TO_LABEL = buildNameMap([
      ['Arcade',          RETRO.arcade],
      ['Atari',           RETRO.atari],
      ['PC Rétro (DOS)',  RETRO.pcRetro],
    ]);

    // ─── Validation plateforme : pour chaque label, les noms IGDB acceptables ──
    // Élimine les faux positifs : "Pokémon Diamond" GBC bootleg, "Link's Awakening"
    // Switch remake, etc. Si le jeu retourné par IGDB n'a pas la bonne plateforme,
    // on le rejette même si son nom matche la liste curée.
    const LABEL_TO_PLATFORMS: Record<string, string[]> = {
      'Wii U': ['wii u'],
      'Wii': ['wii'],
      'GameCube': ['nintendo gamecube'],
      'Nintendo 64': ['nintendo 64'],
      'Super Nintendo (SNES)': ['super nintendo entertainment system', 'super famicom'],
      'NES': ['nintendo entertainment system', 'family computer'],
      'Nintendo 3DS': ['nintendo 3ds', 'new nintendo 3ds'],
      'Nintendo DS': ['nintendo ds'],
      'Game Boy Advance': ['game boy advance'],
      'Game Boy / Color': ['game boy', 'game boy color'],
      'PlayStation 3': ['playstation 3'],
      'PlayStation 2': ['playstation 2'],
      'PlayStation 1': ['playstation'],
      'PS Vita': ['playstation vita'],
      'PSP': ['playstation portable'],
      'Xbox 360': ['xbox 360'],
      'Xbox': ['xbox'],
      'Dreamcast': ['dreamcast'],
      'Saturn': ['sega saturn'],
      'Mega Drive / Genesis': ['sega mega drive/genesis'],
      'Arcade': ['arcade'],
      'PC Rétro (DOS)': ['dos'],
      'Atari': ['atari 2600', 'atari 5200', 'atari 7800', 'atari 8-bit', 'atari st'],
    };

    // Filtre rétro + tagging + validation plateforme.
    // Dédoublonnage par ID IGDB, et garde l'entrée la mieux notée si plusieurs
    // candidats matchent (ex. "Tetris" peut avoir plusieurs entrées sur GB).
    const cleanRetro = (raw: any[], nameMap: Record<string, string>) => {
      // Première passe : groupe les candidats par (label, nom normalisé) pour ne
      // garder que LA meilleure version (la plus notée) de chaque jeu.
      const bestByKey = new Map<string, any>();
      for (const g of raw) {
        if (BAD_CATEGORIES.has(g.category)) continue;
        if (this.isJunk(g) || !g.cover) continue;
        const label = nameMap[(g.name ?? '').toLowerCase()];
        if (!label) continue;
        // Vérif plateforme : le jeu doit être réellement sorti sur la console du label
        const validPlats = LABEL_TO_PLATFORMS[label] ?? [];
        const platNames  = (g.platforms ?? []).map((p: any) => (p.name ?? '').toLowerCase());
        if (!validPlats.some((vp) => platNames.includes(vp))) continue;
        const key = `${label}|${(g.name ?? '').toLowerCase()}`;
        const prev = bestByKey.get(key);
        if (!prev || (g.total_rating_count ?? 0) > (prev.total_rating_count ?? 0)) {
          (g as any)._originConsole = label;
          bestByKey.set(key, g);
        }
      }
      return [...bestByKey.values()]
        .map((g) => ({ ...mapGameCard(g), originConsole: (g as any)._originConsole as string }))
        .slice(0, 1000);
    };

    // Sorties du mois — triées par proximité à aujourd'hui (|date - now| asc)
    // → les jeux qui sortent le plus proche d'aujourd'hui (passé ou futur) en tête.
    // Filtre assoupli : on inclut les jeux sans info plateforme (IGDB lag sur nouvelles sorties)
    // mais on exclut les jeux dont TOUTES les plateformes sont mobile/browser.
    const result = {
      spotlight,
      releases      : cleanReleases(recentReleasesRaw, upcomingReleasesRaw, hypedRaw),
      trending      : trendingMapped,
      rpg           : rpgMapped,
      action        : actionMapped,
      indie         : indieMapped,
      goty          : gotyMapped,
      pvp           : pvpMapped,
      freeToPlay    : ftpMapped,
      retroNintendo : cleanRetro(retroNintendoRaw,    NIN_NAME_TO_LABEL),
      retroPS       : cleanRetro(retroPlaystationRaw, PS_NAME_TO_LABEL),
      retroXbox     : cleanRetro(retroXboxRaw,        XBOX_NAME_TO_LABEL),
      retroSega     : cleanRetro(retroSegaRaw,        SEGA_NAME_TO_LABEL),
      retroOther    : cleanRetro(retroOtherRaw,       OTHER_NAME_TO_LABEL),
    };

    console.log(`🏠 Home: spotlight=${result.spotlight.length} | releases=${result.releases.length} (past=${result.releases.filter((g) => g.releaseDateIso && g.releaseDateIso <= new Date().toISOString().split('T')[0]).length} future=${result.releases.filter((g) => g.releaseDateIso && g.releaseDateIso > new Date().toISOString().split('T')[0]).length}) | trending=${result.trending.length} | rpg=${result.rpg.length} | action=${result.action.length} | indie=${result.indie.length} | goty=${result.goty.length} | pvp=${result.pvp.length} | ftp=${result.freeToPlay.length} | retro: nin=${result.retroNintendo.length} ps=${result.retroPS.length} xbox=${result.retroXbox.length} sega=${result.retroSega.length} other=${result.retroOther.length}`);

    this.homeCache = { data: result, spotlightPool, expiresAt: Date.now() + this.HOME_CACHE_TTL };
    return result;
  }

  // ─── Spotlight : tirage pondéré aléatoire dans le pool ──────────────────────
  // Algorithme Efraimidis-Spirakis (weighted reservoir sampling sans remplacement).
  // Poids = follows (hype) × récence × qualité — les jeux hypés/récents/bien notés
  // sortent plus souvent, mais la variété est garantie à chaque requête.
  private pickSpotlight(pool: any[], n: number): any[] {
    if (pool.length <= n) return pool;
    const cyear = new Date().getFullYear();
    const weightOf = (g: any): number => {
      const rating  = g.totalRating ?? 70;
      const year    = g.releaseYear ?? 2020;
      const age     = cyear - year;
      const recency = age <= 1 ? 3.0 : age <= 2 ? 1.8 : age <= 4 ? 1.0 : 0.5;
      const ratingF = Math.max(0.1, (rating - 60) / 40);   // 0.25→1 sur 70→100
      const hypeF   = 1 + Math.log10((g.follows ?? 0) + 1); // 1→~4
      return Math.max(0.05, hypeF * recency * ratingF);
    };
    return pool
      .map((g) => ({ g, key: -Math.log(Math.random()) / weightOf(g) }))
      .sort((a, b) => a.key - b.key)
      .slice(0, n)
      .map((x) => x.g);
  }

  // ─── SECTIONS PERSONNALISÉES ─────────────────────────────────────────────────

  async getPersonalizedSections(userId: string): Promise<any[]> {
    const cached = this.personalizedCache.get(userId);
    if (cached && Date.now() < cached.expiresAt) {
      console.log(`🎯 Sections perso depuis cache pour ${userId}`);
      return cached.data;
    }

    // Récupère les jeux de la bibliothèque avec leurs genres
    const library = await this.prisma.userGame.findMany({
      where: { userId },
      include: { game: { select: { genres: true } } },
    });

    if (!library.length) {
      this.personalizedCache.set(userId, { data: [], expiresAt: Date.now() + this.PERSONALIZED_CACHE_TTL });
      return [];
    }

    // Compte les genres (par canonical ID)
    const genreCount: Record<number, number> = {};
    for (const entry of library) {
      const genres: string[] = entry.game.genres ? JSON.parse(entry.game.genres) : [];
      for (const name of genres) {
        const id = GENRE_NAME_TO_ID[name];
        if (id && GENRE_SECTION_DEFS[id]) {
          genreCount[id] = (genreCount[id] || 0) + 1;
        }
      }
    }

    if (!Object.keys(genreCount).length) {
      this.personalizedCache.set(userId, { data: [], expiresAt: Date.now() + this.PERSONALIZED_CACHE_TTL });
      return [];
    }

    // Top 2 genres triés par fréquence (avec dédup sur le titre de section)
    const seenTitles = new Set<string>();
    const topGenreIds = Object.entries(genreCount)
      .sort(([, a], [, b]) => b - a)
      .map(([id]) => Number(id))
      .filter((id) => {
        const def = GENRE_SECTION_DEFS[id];
        if (!def) return false;
        if (seenTitles.has(def.title)) return false;
        seenTitles.add(def.title);
        return true;
      })
      .slice(0, 2);

    console.log(`🎮 Sections perso pour ${userId}: genres [${topGenreIds.join(',')}]`);

    const F = 'fields name, cover.url, first_release_date, category, platforms.name, total_rating, total_rating_count;';
    const BAD_GENRE_CATS = new Set([1, 2, 3, 5, 6, 7, 9]); // exclut expansions + remasters

    // Score : note × log(reviews) × boost récence DOMINANT.
    // Récence varie de 12× (cette année) à 0.25× (>15 ans) — ratio 48× pour qu'un
    // jeu très récent même moyennement noté écrase un classique mieux noté mais ancien.
    // Le rating reste un multiplicateur (~50→95 = ratio 1.9×) donc nettement moins fort.
    const cyear = new Date().getFullYear();
    const scorePerso = (g: any): number => {
      const rating  = g.total_rating       ?? 70;
      const count   = g.total_rating_count ?? 1;
      const year    = g.first_release_date ? new Date(g.first_release_date * 1000).getFullYear() : 2000;
      const age     = cyear - year;
      const recency = age <= 1 ? 12.0 : age <= 2 ? 7.0 : age <= 4 ? 3.5 : age <= 8 ? 1.6 : age <= 15 ? 0.7 : 0.25;
      return rating * Math.log10(count + 1) * recency;
    };

    const sections: any[] = [];
    for (const genreId of topGenreIds) {
      const def = GENRE_SECTION_DEFS[genreId];
      try {
        const raw = await this.igdbPost(`
          ${F}
          where ${def.where} & involved_companies != null;
          sort total_rating_count desc; limit 60;
        `);
        await this.sleep(260);
        const games = raw
          .filter((g: any) => !BAD_GENRE_CATS.has(g.category) && !this.isMobileOrBrowser(g) && !this.isJunk(g) && g.cover)
          .sort((a: any, b: any) => scorePerso(b) - scorePerso(a))
          .map(mapGameCard)
          .slice(0, 30);
        if (games.length >= 4) {
          sections.push({ title: def.title, games, genreId });
        }
      } catch (e: any) {
        console.error(`❌ Section perso genre ${genreId} failed:`, e.message);
      }
    }

    console.log(`✅ Sections perso: ${sections.length} sections générées`);
    this.personalizedCache.set(userId, { data: sections, expiresAt: Date.now() + this.PERSONALIZED_CACHE_TTL });
    return sections;
  }

  // ─── STEAM TRENDING ─────────────────────────────────────────────────────────
  // Source : SteamSpy top100in2weeks (sans clé API)
  // Cross-référence IGDB via external_games.uid → 0 doublon (même ID IGDB)

  private async getSteamTrending(): Promise<any[]> {
    if (this.steamCache && Date.now() < this.steamCache.expiresAt) {
      console.log('🎯 Steam trending depuis cache');
      return this.steamCache.data;
    }

    try {
      // 1. Top 100 jeux les plus joués (SteamSpy, sans clé API)
      const steamRes = await axios.get(
        'https://steamspy.com/api.php?request=top100in2weeks',
        { timeout: 8000 },
      );
      // SteamSpy renvoie un objet { "appid": { appid, name, players_2weeks, ... }, ... }
      const entries: { appid: number; players_2weeks: number }[] =
        Object.values(steamRes.data || {}) as any;

      if (!entries.length) return [];

      // 2. On trie par joueurs sur 2 semaines et prend les 40 premiers
      entries.sort((a, b) => (b.players_2weeks ?? 0) - (a.players_2weeks ?? 0));
      const appIds = entries.slice(0, 40).map((r) => `"${r.appid}"`).join(',');

      // 3. Batch lookup IGDB par Steam app ID — 0 doublon car ID IGDB unique
      const raw = await this.igdbPost(`
        fields name, cover.url, first_release_date, category, platforms.name,
               total_rating, total_rating_count;
        where external_games.uid = (${appIds}) & involved_companies != null;
        sort total_rating_count desc; limit 25;
      `);

      console.log(`🎮 Steam lookup: ${entries.length} appids → ${raw.length} trouvés dans IGDB`);

      const BAD_CATEGORIES = new Set([1, 3, 5, 6, 7]);
      const results = raw
        .filter((g: any) => {
          if (BAD_CATEGORIES.has(g.category)) return false;
          return !this.isMobileOrBrowser(g) && !this.isJunk(g) && g.cover;
        })
        .map(mapGameCard)
        .slice(0, 20);

      this.steamCache = { data: results, expiresAt: Date.now() + this.STEAM_CACHE_TTL };
      return results;
    } catch (err: any) {
      console.error('❌ Steam trending failed:', err.message);
      return [];
    }
  }

  // ─── DETAIL ─────────────────────────────────────────────────────────────────

  // CheapShark store ID → nom lisible (liste complète CheapShark)
  private readonly CS_STORES: Record<string, string> = {
    '1':  'Steam',           '2':  'GamersGate',     '3':  'GreenManGaming',
    '7':  'GOG',             '8':  'Origin / EA',    '11': 'Humble Store',
    '13': 'Uplay',           '14': 'IndieGameStand', '15': 'Fanatical',
    '21': 'WinGameStore',    '23': 'GameBillet',     '24': 'Voidu',
    '25': 'Epic Games',      '27': 'Gamesplanet',    '29': '2Game',
    '30': 'IndieGala',       '31': 'Blizzard',       '32': 'AllYouPlay',
    '33': 'DLGamer',         '34': 'Noctre',         '36': 'DreamGame',
  };

  // Normalise un nom de jeu pour la comparaison (minuscules, sans ponctuation)
  // ─── Cache OpenCritic (TTL 24h) ──────────────────────────────────────────
  private ocCache = new Map<number, {
    score: number | null; pct: number | null; numReviews: number;
    url: string | null; ts: number;
  }>();

  private async fetchOpenCritic(gameId: number, title: string) {
    const cached = this.ocCache.get(gameId);
    if (cached && Date.now() - cached.ts < 24 * 3600 * 1000) return cached;

    try {
      const search = await axios.get('https://api.opencritic.com/api/game/search', {
        params: { criteria: title }, timeout: 4000,
      });
      if (!search.data?.length) { this.ocCache.set(gameId, { score: null, pct: null, numReviews: 0, url: null, ts: Date.now() }); return null; }

      // Cherche le meilleur match par titre
      const match = search.data.find((r: any) => this.gameNameMatches(title, r.name)) ?? search.data[0];
      if (!match) { this.ocCache.set(gameId, { score: null, pct: null, numReviews: 0, url: null, ts: Date.now() }); return null; }

      const detail = await axios.get(`https://api.opencritic.com/api/game/${match.id}`, { timeout: 4000 });
      const d = detail.data;

      const result = {
        score:      d.topCriticScore != null ? Math.round(d.topCriticScore) : null,
        pct:        d.percentRecommended != null ? Math.round(d.percentRecommended) : null,
        numReviews: d.numReviews ?? 0,
        url:        `https://opencritic.com/game/${match.id}`,
        ts:         Date.now(),
      };
      this.ocCache.set(gameId, result);
      return result;
    } catch {
      this.ocCache.set(gameId, { score: null, pct: null, numReviews: 0, url: null, ts: Date.now() });
      return null;
    }
  }

  private normGameName(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  }

  // Vérifie que deux noms de jeux sont suffisamment proches
  private gameNameMatches(target: string, candidate: string): boolean {
    const t = this.normGameName(target);
    const c = this.normGameName(candidate);
    if (!t || !c) return false;
    if (t === c) return true;
    if (t.includes(c) || c.includes(t)) return true;
    // Chevauchement de mots significatifs (longueur > 2)
    const sig = (s: string) => s.split(' ').filter((w) => w.length > 2);
    const tWords = sig(t);
    const cSet   = new Set(sig(c));
    const matched = tWords.filter((w) => cSet.has(w)).length;
    const threshold = Math.ceil(Math.min(tWords.length, cSet.size) * 0.6);
    return matched >= threshold && threshold > 0;
  }

  // Récupère les meilleures promos PC via CheapShark (sans clé API)
  // Validation du nom : évite les faux positifs (ex. "Pragmata" → jeu aléatoire)
  private async fetchCheapSharkDeals(gameName: string): Promise<any[]> {
    try {
      // Étape 1 : chercher par titre, prendre les 3 premiers candidats
      const searchRes = await axios.get('https://www.cheapshark.com/api/1.0/games', {
        params: { title: gameName, limit: 3 },
        timeout: 4000,
      });
      if (!searchRes.data?.length) return [];

      // Étape 2 : pour chaque candidat, valider le titre via GET ?id=
      for (const candidate of searchRes.data.slice(0, 3)) {
        const infoRes = await axios.get('https://www.cheapshark.com/api/1.0/games', {
          params: { id: candidate.gameID },
          timeout: 4000,
        });
        const info  = infoRes.data?.info;
        const deals = infoRes.data?.deals;
        if (!info?.title || !deals?.length) continue;

        if (!this.gameNameMatches(gameName, info.title)) {
          console.log(`⚠️ CheapShark: "${info.title}" ≠ "${gameName}", on passe`);
          continue;
        }

        console.log(`💰 CheapShark: "${info.title}" validé pour "${gameName}" (${deals.length} deals)`);
        return deals.slice(0, 6).map((d: any) => ({
          storeId:     d.storeID,
          storeName:   this.CS_STORES[d.storeID] || `Store ${d.storeID}`,
          salePrice:   d.price,
          normalPrice: d.retailPrice,
          savings:     parseFloat(d.savings || '0'),
          dealUrl:     `https://www.cheapshark.com/redirect?dealID=${d.dealID}`,
        }));
      }

      return []; // aucun candidat validé
    } catch (err: any) {
      console.warn('⚠️ CheapShark unavailable:', err.message?.slice(0, 60));
      return [];
    }
  }

  /** HLTB via IGDB désactivé — endpoint game_time_to_beat introuvable (404).
   *  TODO: trouver la bonne source (HowLongToBeat API directe, autre endpoint IGDB...) */
  private async fetchTtb(_gameId: number): Promise<{ main: number | null; sides: number | null; comp: number | null }> {
    return { main: null, sides: null, comp: null };
  }

  async getById(igdbId: number) {
    const dbGame = await this.prisma.game.findUnique({ where: { id: igdbId } });

    // Deux requêtes IGDB en parallèle : données jeu + temps de complétion
    const [gameRaw, ttbData] = await Promise.all([
      this.igdbPost(`
        fields name, cover.url, summary, first_release_date,
               platforms.id, platforms.name,
               genres.name,
               game_modes.name,
               involved_companies.company.name, involved_companies.developer, involved_companies.publisher,
               total_rating, total_rating_count,
               screenshots.url, videos.video_id,
               similar_games.name, similar_games.cover.url, similar_games.id,
               websites.url, websites.category;
        where id = ${igdbId};
      `),
      this.fetchTtb(igdbId),
    ]);

    const g = gameRaw[0];
    if (!g) throw new HttpException('Jeu non trouvé', HttpStatus.NOT_FOUND);

    // ─── Temps de complétion : IGDB en priorité, sinon DB ────────────────────
    const timeToBeatMain          = ttbData.main  ?? dbGame?.timeToBeatMain  ?? null;
    const timeToBeatSides         = ttbData.sides ?? dbGame?.timeToBeatSides ?? null;
    const timeToBeatCompletionist = ttbData.comp  ?? dbGame?.timeToBeatCompletionist ?? null;

    // ─── Modes de jeu (solo / multi) ─────────────────────────────────────────
    const gameModes: string | null = g.game_modes?.length
      ? g.game_modes.map((m: any) => m.name).join(',')
      : (dbGame?.gameModes ?? null);

    // Cache TTB + gameModes en DB si le jeu y est déjà (non-bloquant, silencieux)
    if (dbGame) {
      const updateData: Record<string, any> = {};
      if (ttbData.main)  updateData.timeToBeatMain          = ttbData.main;
      if (ttbData.sides) updateData.timeToBeatSides         = ttbData.sides;
      if (ttbData.comp)  updateData.timeToBeatCompletionist = ttbData.comp;
      if (gameModes && !dbGame.gameModes) updateData.gameModes = gameModes;
      if (Object.keys(updateData).length > 0) {
        this.prisma.game.update({ where: { id: igdbId }, data: updateData }).catch((e) => console.warn('⚠️ Cache TTB update failed:', e.message));
      }
    }

    // ─── Plateformes structurées ──────────────────────────────────────────────
    const platforms: { id: number; name: string }[] =
      g.platforms?.map((p: any) => ({ id: p.id, name: p.name })) || [];

    // ─── Liens externes (IGDB websites) ──────────────────────────────────────
    // Catégories : 1=officiel, 2=wikia, 3=wikipedia, 5=twitter, 9=youtube,
    //              13=steam, 16=epic, 17=gog, 18=reddit, 19=itch
    const websites: { category: number; url: string }[] =
      g.websites?.map((w: any) => ({ category: w.category, url: w.url })) || [];

    // Steam App ID (pour liens SteamDB / ITAD)
    const steamUrl = websites.find((w) => w.category === 13)?.url || null;
    const steamAppId = steamUrl ? (steamUrl.match(/\/app\/(\d+)/)?.[1] || null) : null;

    // ─── Prix PC (CheapShark) + OpenCritic en parallèle ─────────────────────
    const hasPc = platforms.some((p) =>
      ['pc (microsoft windows)', 'windows', 'mac', 'linux'].some((k) =>
        p.name.toLowerCase().includes(k),
      ),
    );
    const [deals, ocData] = await Promise.all([
      hasPc ? this.fetchCheapSharkDeals(g.name) : Promise.resolve([]),
      this.fetchOpenCritic(igdbId, g.name),
    ]);

    return {
      id: g.id,
      title: g.name,
      coverUrl: fixUrl(g.cover?.url, 't_cover_big'),
      summary: g.summary || null,
      genres: g.genres?.map((genre: any) => genre.name) || [],
      developer: g.involved_companies?.find((c: any) => c.developer)?.company?.name || null,
      publisher: g.involved_companies?.find((c: any) => c.publisher)?.company?.name || null,
      platform: platforms.map((p) => p.name).join(', ') || 'Multi',
      platforms,
      releaseYear: g.first_release_date ? new Date(g.first_release_date * 1000).getFullYear() : null,
      releaseDate: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().split('T')[0] : null,
      totalRating: g.total_rating ? Math.round(g.total_rating) : null,
      totalRatingCount: g.total_rating_count || 0,
      screenshots: (g.screenshots || []).map((s: any) => fixUrl(s.url, 't_screenshot_big')).filter(Boolean),
      videos: g.videos?.map((v: any) => v.video_id) || [],
      similarGames: (g.similar_games || []).slice(0, 6).map((sg: any) => ({
        id: sg.id,
        name: sg.name,
        coverUrl: fixUrl(sg.cover?.url, 't_cover_big'),
      })),
      timeToBeatMain,
      timeToBeatSides,
      timeToBeatCompletionist,
      gameModes,
      websites,
      steamAppId,
      deals,
      openCritic: ocData ? {
        score:      ocData.score,
        pct:        ocData.pct,
        numReviews: ocData.numReviews,
        url:        ocData.url,
      } : null,
    };
  }

  // ─── STATS COMMUNAUTÉ ───────────────────────────────────────────────────────

  async getGameStats(gameId: number) {
    const [entries, reviews] = await Promise.all([
      this.prisma.userGame.findMany({
        where:  { gameId },
        select: { status: true, rating: true, playTime: true },
      }),
      this.prisma.review.findMany({
        where:  { gameId },
        select: { rating: true },
      }),
    ]);

    const totalPlayers = entries.length;
    if (totalPlayers === 0) {
      return { totalPlayers: 0, byStatus: {}, completionRate: 0, avgRating: null, avgPlayTime: null, reviewCount: 0 };
    }

    // Répartition par statut
    const byStatus: Record<string, number> = {};
    let totalPlayTime = 0;
    let playTimeCount = 0;

    for (const e of entries) {
      byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;
      if (e.playTime > 0) { totalPlayTime += e.playTime; playTimeCount++; }
    }

    // Taux de complétion
    const completed = (byStatus['COMPLETED'] ?? 0) + (byStatus['FULL_COMPLETED'] ?? 0);
    const completionRate = Math.round((completed / totalPlayers) * 100);

    // Note moyenne (depuis les reviews, pas la bibliothèque)
    const avgRating = reviews.length > 0
      ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10
      : null;

    // Temps moyen
    const avgPlayTime = playTimeCount > 0 ? Math.round(totalPlayTime / playTimeCount) : null;

    return { totalPlayers, byStatus, completionRate, avgRating, avgPlayTime, reviewCount: reviews.length };
  }

  // ─── AMIS QUI ONT JOUÉ ──────────────────────────────────────────────────────

  async getFriendsWhoPlayed(userId: string, gameId: number) {
    // Récupère tous les abonnements de l'utilisateur
    const follows = await this.prisma.follow.findMany({
      where:  { followerId: userId },
      select: { followingId: true },
    });
    if (follows.length === 0) return [];

    const friendIds = follows.map((f) => f.followingId);

    // Trouve ceux qui ont ce jeu dans leur bibliothèque
    const entries = await this.prisma.userGame.findMany({
      where: { gameId, userId: { in: friendIds } },
      select: {
        status:   true,
        rating:   true,
        playTime: true,
        user: {
          select: { id: true, username: true, displayName: true, avatarUrl: true, accentColor: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return entries.map((e) => ({
      user:     e.user,
      status:   e.status,
      rating:   e.rating,
      playTime: e.playTime,
    }));
  }

  // ─── COLLECTION ─────────────────────────────────────────────────────────────

  async addToCollection(userId: string, gameData: any, status: string = 'WISHLIST') {
    // Récupère modes de jeu + temps HLTB en parallèle depuis IGDB
    let gameModes: string | null = null;
    let timeToBeatMain: number | null = null;
    let timeToBeatSides: number | null = null;
    let timeToBeatCompletionist: number | null = null;

    // Trois requêtes IGDB en parallèle : modes, genres, temps de complétion
    let genresJson: string | null = null;
    try {
      const [modesRaw, ttbData, genreRaw] = await Promise.all([
        this.igdbPost(`fields game_modes.name; where id = ${gameData.id}; limit 1;`),
        this.fetchTtb(gameData.id),
        this.igdbPost(`fields genres.name; where id = ${gameData.id}; limit 1;`),
      ]);
      if (modesRaw[0]?.game_modes?.length) {
        gameModes = modesRaw[0].game_modes.map((m: any) => m.name).join(',');
      }
      timeToBeatMain          = ttbData.main;
      timeToBeatSides         = ttbData.sides;
      timeToBeatCompletionist = ttbData.comp;
      const genreNames = genreRaw[0]?.genres?.map((g: any) => g.name) ?? [];
      if (genreNames.length) genresJson = JSON.stringify(genreNames);
    } catch { /* silencieux */ }

    await this.prisma.game.upsert({
      where: { id: gameData.id },
      create: {
        id: gameData.id,
        title: gameData.name,
        coverUrl: gameData.coverUrl,
        platform: gameData.platforms,
        genres: genresJson,
        gameModes,
        timeToBeatMain,
        timeToBeatSides,
        timeToBeatCompletionist,
      },
      update: {
        ...(genresJson           ? { genres: genresJson }   : {}),
        ...(gameModes            ? { gameModes }            : {}),
        ...(timeToBeatMain       ? { timeToBeatMain }       : {}),
        ...(timeToBeatSides      ? { timeToBeatSides }      : {}),
        ...(timeToBeatCompletionist ? { timeToBeatCompletionist } : {}),
      },
    });

    const VALID_STATUSES = ['WISHLIST', 'BACKLOG', 'PLAYING', 'COMPLETED', 'DROPPED', 'FULL_COMPLETED'];
    const safeStatus = VALID_STATUSES.includes(status) ? status : 'WISHLIST';

    let entry: any;
    try {
      entry = await this.prisma.userGame.create({
        data: { userId, gameId: gameData.id, status: safeStatus as any },
        include: { game: true },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') throw new HttpException('Déjà dans ta collection', HttpStatus.CONFLICT);
      throw error;
    }

    // ── Gamification + Feed (fire-and-forget) ────────────────────────────────
    this.gamification.rewardLibraryAction(userId, 'add', { newStatus: safeStatus }).catch(() => {});
    this.social.pushEvent(userId, 'GAME_ADDED', {
      gameId:    entry.game.id,
      gameTitle: entry.game.title,
      coverUrl:  entry.game.coverUrl ?? undefined,
      payload:   { status: safeStatus },
    }).catch(() => {});

    return entry;
  }

  // ─── REVIEWS ────────────────────────────────────────────────────────────────

  async getReviews(gameId: number) {
    return this.prisma.review.findMany({
      where: { gameId },
      select: {
        id: true, rating: true, body: true, hasSpoiler: true,
        createdAt: true, commentCount: true,
        user: { select: { id: true, username: true, avatarUrl: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async upsertReview(userId: string, gameId: number, rating: number, body: string | null, hasSpoiler: boolean) {
    const game = await this.prisma.game.findUnique({ where: { id: gameId } });
    if (!game) throw new HttpException("Ajoutez le jeu à votre collection d'abord", HttpStatus.NOT_FOUND);

    return this.prisma.review.upsert({
      where: { userId_gameId: { userId, gameId } },
      create: { userId, gameId, rating, body, hasSpoiler },
      update: { rating, body, hasSpoiler },
      include: { user: { select: { id: true, username: true, avatarUrl: true } } },
    });
  }

  // ─── SUGGEST (autocomplete rapide) ──────────────────────────────────────────

  async suggest(query: string): Promise<any[]> {
    if (query.trim().length < 2) return [];
    const cleanQuery = query.replace(/"/g, '').slice(0, 50);
    const raw = await this.igdbPost(`
      search "${cleanQuery}";
      fields name, cover.url, first_release_date, category;
      where cover != null
        & (category = null | category = 0 | category = 4 | category = 8 | category = 9);
      limit 10;
    `);
    return raw
      .filter((g: any) => g.cover?.url && g.first_release_date)
      .slice(0, 6)
      .map((g: any) => ({
        id: g.id,
        name: g.name,
        coverUrl: fixUrl(g.cover?.url, 't_thumb'),
        releaseYear: g.first_release_date
          ? new Date(g.first_release_date * 1000).getFullYear()
          : null,
      }));
  }
}
