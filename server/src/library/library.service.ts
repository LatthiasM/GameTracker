import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { GamificationService } from '../gamification/gamification.service';
import { BADGE_DEFS, XP_PER_LEVEL } from '../gamification/gamification.constants';
import { SocialService } from '../social/social.service';
import axios from 'axios';

/** Distance de Levenshtein — pour choisir le meilleur résultat IGDB */
function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
  return dp[m][n];
}

@Injectable()
export class LibraryService {
  constructor(
    private prisma: PrismaService,
    private gamification: GamificationService,
    private social: SocialService,
  ) {}

  async getLibrary(userId: string) {
    const entries = await this.prisma.userGame.findMany({
      where: { userId },
      include: { game: true },
      orderBy: { updatedAt: 'desc' },
    });

    const totalPlayTime = entries.reduce((acc, e) => acc + e.playTime, 0);
    const byStatus = entries.reduce(
      (acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; },
      {} as Record<string, number>,
    );

    return { entries, stats: { totalPlayTime, byStatus, total: entries.length } };
  }

  /** Retourne { gameId: { id: entryId, status } } — léger, pour la homepage */
  async getGameIds(userId: string): Promise<Record<number, { id: string; status: string }>> {
    const entries = await this.prisma.userGame.findMany({
      where: { userId },
      select: { id: true, gameId: true, status: true },
    });
    return Object.fromEntries(entries.map((e) => [e.gameId, { id: e.id, status: e.status }]));
  }

  async updateEntry(
    requesterId: string,
    entryId: string,
    data: {
      status?: string;
      playTime?: number;
      rating?: number | null;
      notes?: string | null;
      isFavorite?: boolean;
      speedrunPB?: number | null;
      ownedPlatform?: string | null;
    },
  ) {
    const entry = await this.prisma.userGame.findUnique({ where: { id: entryId } });
    if (!entry) throw new NotFoundException('Entrée non trouvée');
    if (entry.userId !== requesterId) throw new ForbiddenException('Accès refusé');

    const prevStatus = entry.status as string;

    const updated = await this.prisma.userGame.update({
      where: { id: entryId },
      data: {
        ...(data.status                  && { status:     data.status as any }),
        ...(data.playTime  !== undefined && { playTime:   data.playTime }),
        ...(data.rating    !== undefined && { rating:     data.rating }),
        ...(data.notes     !== undefined && { notes:      data.notes }),
        ...(data.isFavorite !== undefined && { isFavorite: data.isFavorite }),
        ...(data.speedrunPB    !== undefined && { speedrunPB:    data.speedrunPB }),
        ...(data.ownedPlatform !== undefined && { ownedPlatform: data.ownedPlatform }),
      },
      include: { game: true },
    });

    // ── Gamification + Feed (fire-and-forget) ─────────────────────────────────
    if (data.status && data.status !== prevStatus) {
      this.gamification.rewardLibraryAction(requesterId, 'status_change', {
        prevStatus, newStatus: data.status,
      }).catch(() => {});

      // Feed : on publie seulement les changements significatifs
      const NOTABLE = ['PLAYING', 'COMPLETED', 'FULL_COMPLETED'];
      if (NOTABLE.includes(data.status)) {
        this.social.pushEvent(requesterId, 'STATUS_CHANGED', {
          gameId:    updated.game.id,
          gameTitle: updated.game.title,
          coverUrl:  updated.game.coverUrl ?? undefined,
          payload:   { status: data.status },
        }).catch(() => {});
      }
    }
    if (data.rating !== undefined && data.rating != null) {
      this.gamification.rewardLibraryAction(requesterId, 'rate', { hasRating: true }).catch(() => {});
      this.social.pushEvent(requesterId, 'GAME_RATED', {
        gameId:    updated.game.id,
        gameTitle: updated.game.title,
        coverUrl:  updated.game.coverUrl ?? undefined,
        payload:   { rating: data.rating },
      }).catch(() => {});
    }
    if (data.notes !== undefined) {
      this.gamification.rewardLibraryAction(requesterId, 'notes', {
        hasNotes: !!data.notes && data.notes.trim().length >= 30,
      }).catch(() => {});
    }

    return updated;
  }

  /** Modifie le statut de plusieurs entrées d'un coup */
  async updateBulkStatus(userId: string, entryIds: string[], status: string) {
    return this.prisma.userGame.updateMany({
      where: { id: { in: entryIds }, userId },
      data: { status: status as any },
    });
  }

  async removeFromLibrary(requesterId: string, entryId: string) {
    const entry = await this.prisma.userGame.findUnique({ where: { id: entryId } });
    if (!entry) throw new NotFoundException('Entrée non trouvée');
    if (entry.userId !== requesterId) throw new ForbiddenException('Accès refusé');

    await this.prisma.userGame.delete({ where: { id: entryId } });
    return { success: true };
  }

  /** Stats enrichies — byStatus + profil de goût (topGenres, topPlatforms) */
  async getStats(userId: string) {
    const entries = await this.prisma.userGame.findMany({
      where: { userId },
      select: {
        status: true,
        rating: true,
        ownedPlatform: true,
        game: { select: { genres: true } },
      },
    });

    const byStatus = entries.reduce(
      (acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; },
      {} as Record<string, number>,
    );

    // Poids par statut — DROPPED ne compte pas, terminé compte le plus
    const STATUS_WEIGHT: Record<string, number> = {
      FULL_COMPLETED: 4, COMPLETED: 3, PLAYING: 2,
      WISHLIST: 1, BACKLOG: 1, DROPPED: 0,
    };

    const genreScores: Record<string, number> = {};
    const platformCount: Record<string, number> = {};

    for (const entry of entries) {
      if (entry.ownedPlatform) {
        platformCount[entry.ownedPlatform] = (platformCount[entry.ownedPlatform] || 0) + 1;
      }

      const baseWeight = STATUS_WEIGHT[entry.status] ?? 0;
      if (baseWeight === 0 || !entry.game?.genres) continue;

      let genres: string[] = [];
      try { genres = JSON.parse(entry.game.genres); } catch { continue; }

      // Note 1-10 → facteur 0.5 à 1.5 ; sans note → 1
      const ratingFactor = entry.rating != null ? 0.5 + entry.rating / 10 : 1;
      const score = baseWeight * ratingFactor;

      for (const genre of genres) {
        genreScores[genre] = (genreScores[genre] || 0) + score;
      }
    }

    const topGenres = Object.entries(genreScores)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([genre]) => genre);

    const topPlatforms = Object.entries(platformCount)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([platform]) => platform);

    return { total: entries.length, byStatus, topGenres, topPlatforms };
  }

  /** Stats enrichies pour la page /library/stats */
  async getDetailedStats(userId: string) {
    const entries = await this.prisma.userGame.findMany({
      where: { userId },
      select: {
        status:        true,
        rating:        true,
        playTime:      true,
        ownedPlatform: true,
        addedAt:       true,
        game: {
          select: { id: true, title: true, coverUrl: true, genres: true, platform: true },
        },
      },
      orderBy: { addedAt: 'asc' },
    });

    // ── 1) Statuts ───────────────────────────────────────────────────────────
    const byStatus: Record<string, number> = {};
    for (const e of entries) byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;

    // ── 2) Genres ────────────────────────────────────────────────────────────
    const genreMap: Record<string, { count: number; playTime: number }> = {};
    for (const e of entries) {
      let genres: string[] = [];
      try { genres = e.game.genres ? JSON.parse(e.game.genres) : []; } catch { genres = []; }
      for (const g of genres) {
        if (!genreMap[g]) genreMap[g] = { count: 0, playTime: 0 };
        genreMap[g].count++;
        genreMap[g].playTime += e.playTime;
      }
    }
    const topGenres = Object.entries(genreMap)
      .sort(([, a], [, b]) => b.count - a.count)
      .slice(0, 12)
      .map(([name, v]) => ({ name, ...v }));

    // ── 3) Distribution des notes (1-10) ─────────────────────────────────────
    const ratingDist: { rating: number; count: number }[] = Array.from(
      { length: 10 }, (_, i) => ({ rating: i + 1, count: 0 }),
    );
    let ratingSum = 0, ratingCount = 0;
    for (const e of entries) {
      if (e.rating != null) {
        const idx = Math.min(Math.max(Math.round(e.rating), 1), 10) - 1;
        ratingDist[idx].count++;
        ratingSum += e.rating;
        ratingCount++;
      }
    }
    const avgRating = ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null;

    // ── 4) Top jeux par temps de jeu ─────────────────────────────────────────
    const topByPlayTime = [...entries]
      .filter((e) => e.playTime > 0)
      .sort((a, b) => b.playTime - a.playTime)
      .slice(0, 10)
      .map((e) => ({
        title:    e.game.title,
        coverUrl: e.game.coverUrl,
        playTime: e.playTime,
        status:   e.status,
      }));

    // ── 5) Heatmap activité (365 derniers jours) ──────────────────────────────
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    const activity: Record<string, number> = {};
    for (const e of entries) {
      if (new Date(e.addedAt) >= oneYearAgo) {
        const day = new Date(e.addedAt).toISOString().split('T')[0];
        activity[day] = (activity[day] ?? 0) + 1;
      }
    }

    // ── 6) Totaux ────────────────────────────────────────────────────────────
    const totalPlayTime  = entries.reduce((s, e) => s + e.playTime, 0);
    const completedCount = (byStatus['COMPLETED'] ?? 0) + (byStatus['FULL_COMPLETED'] ?? 0);

    return {
      total: entries.length,
      totalPlayTime,
      completedCount,
      avgRating,
      byStatus,
      topGenres,
      ratingDist,
      topByPlayTime,
      activity,
    };
  }

  async getPublicLibrary(username: string) {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: {
        id: true, username: true,
        displayName: true, avatarUrl: true, bannerUrl: true,
        bio: true, accentColor: true,
        location: true, birthYear: true,
        isPublic: true, pinnedGameIds: true,
        xp: true, level: true,
        createdAt: true,
        badges: { select: { badgeId: true, earnedAt: true }, orderBy: { earnedAt: 'asc' } },
      },
    });
    if (!user) throw new NotFoundException('Utilisateur non trouvé');
    if (!user.isPublic) {
      throw new ForbiddenException('Ce profil est privé');
    }

    const entries = await this.prisma.userGame.findMany({
      where: { userId: user.id },
      include: { game: true },
      orderBy: { updatedAt: 'desc' },
    });

    // Hydratation des jeux épinglés depuis la liste curée — on tire de `entries`
    // d'abord (déjà chargé), puis fallback DB pour les IDs absents de la lib.
    let pinnedGames: any[] = [];
    if (user.pinnedGameIds) {
      try {
        const ids: number[] = JSON.parse(user.pinnedGameIds).slice(0, 10);
        const fromLib = new Map(entries.map((e) => [e.game.id, e.game]));
        const missingIds = ids.filter((id) => !fromLib.has(id));
        const fallback = missingIds.length > 0
          ? await this.prisma.game.findMany({
              where: { id: { in: missingIds } },
              select: { id: true, title: true, coverUrl: true, platform: true },
            })
          : [];
        const fallbackMap = new Map(fallback.map((g) => [g.id, g]));
        pinnedGames = ids
          .map((id) => fromLib.get(id) ?? fallbackMap.get(id))
          .filter(Boolean)
          .map((g: any) => ({ id: g.id, title: g.title, coverUrl: g.coverUrl, platform: g.platform }));
      } catch { /* ignore JSON corrompu */ }
    }

    const totalPlayTime = entries.reduce((acc, e) => acc + e.playTime, 0);
    const byStatus = entries.reduce(
      (acc, e) => { acc[e.status] = (acc[e.status] || 0) + 1; return acc; },
      {} as Record<string, number>,
    );
    const completedCount = entries.filter(
      (e) => e.status === 'COMPLETED' || e.status === 'FULL_COMPLETED',
    ).length;

    // ── Hydratation des badges ────────────────────────────────────────────────
    const earnedBadgeMap = new Map((user.badges ?? []).map((b) => [b.badgeId, b.earnedAt]));
    const badges = BADGE_DEFS.map((def) => ({
      id: def.id, label: def.label, icon: def.icon, desc: def.desc,
      earned:   earnedBadgeMap.has(def.id),
      earnedAt: earnedBadgeMap.get(def.id) ?? null,
    }));

    // ── Infos XP ─────────────────────────────────────────────────────────────
    const rawXP  = user.xp  ?? 0;
    const rawLvl = user.level ?? 1;
    const xpInfo = {
      xp: rawXP, level: rawLvl,
      xpInCurrentLevel: rawXP % XP_PER_LEVEL,
      xpToNextLevel:    XP_PER_LEVEL - (rawXP % XP_PER_LEVEL),
      xpPerLevel:       XP_PER_LEVEL,
    };

    // On ne renvoie pas les champs internes bruts au client
    const { pinnedGameIds: _drop, badges: _dropB, xp: _dropXp, level: _dropLvl, ...publicUser } = user as any;

    return {
      user: publicUser,
      pinnedGames,
      badges,
      xpInfo,
      entries,
      stats: { totalPlayTime, byStatus, total: entries.length, completedCount },
    };
  }

  // ─── Import Steam ─────────────────────────────────────────────────────────────

  private sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }

  /**
   * Résout un profil Steam (SteamID64 ou URL vanity) → SteamID64
   * Exemples acceptés :
   *   76561197960287930         (SteamID64 brut)
   *   https://steamcommunity.com/id/gabelogannewell
   *   gabelogannewell           (vanity URL)
   */
  private async resolveSteamId(input: string): Promise<string> {
    const clean = input.trim();

    // SteamID64 brut = 17 chiffres commençant par 7656
    if (/^7656\d{13}$/.test(clean)) return clean;

    // URL /profiles/76561198332132154 → SteamID64 directement (pas besoin de l'API)
    const profilesMatch = clean.match(/steamcommunity\.com\/profiles\/(7656\d{13})/);
    if (profilesMatch) return profilesMatch[1];

    // URL /id/monpseudo → vanity à résoudre
    let vanity = clean;
    const urlMatch = clean.match(/steamcommunity\.com\/id\/([^\/\?]+)/);
    if (urlMatch) vanity = urlMatch[1];

    const key = process.env.STEAM_API_KEY;
    if (!key) throw new BadRequestException('Steam API non configurée (clé manquante)');

    const res = await axios.get('https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/', {
      params: { key, vanityurl: vanity },
      timeout: 8000,
    });

    if (res.data?.response?.success !== 1) {
      throw new BadRequestException(`Profil Steam introuvable pour : ${vanity}`);
    }
    return res.data.response.steamid as string;
  }

  /**
   * Normalise un titre Steam pour la recherche IGDB :
   * - retire ™ ® ©
   * - retire les suffixes d'édition (Director's Cut, Remastered, Definitive Edition…)
   */
  private normalizeSteamName(name: string): string {
    return name
      .replace(/[™®©]/g, '')
      .replace(/\s*[:\-–]\s*(Director'?s? Cut|Definitive Edition|Complete Edition|Gold Edition|Enhanced Edition|Ultimate Edition|GOTY|Game of the Year)\s*/gi, '')
      .replace(/\s+(REMASTERED|ENHANCED|RENEWED)\s*/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Retourne true si le nom Steam ressemble à un DLC/OST/Outil (à ignorer) */
  private isSteamNonGame(name: string): boolean {
    return /\b(soundtrack|ost|artbook|dlc|season pass|demo|beta|prologue|preorder bonus|bonus content|dedicated server|sdk|editor|toolkit)\b/i.test(name);
  }

  /**
   * Cherche un jeu dans la DB locale ou IGDB par titre Steam,
   * et l'insère en DB si trouvé sur IGDB.
   */
  private async resolveIgdbGame(
    steamName: string,
    igdbPost: (query: string) => Promise<any[]>,
  ): Promise<{ id: number; title: string } | null> {
    // 1) Chercher dans la DB locale — correspondance exacte uniquement (évite les mix HK/Silksong)
    const local = await this.prisma.game.findFirst({
      where: { title: { equals: steamName, mode: 'insensitive' } },
      select: { id: true, title: true },
    });
    if (local) return local;

    // 2) Appel IGDB — on essaie deux variantes du nom
    const normalized = this.normalizeSteamName(steamName);

    // Catégories : 0=main, 3=bundle, 8=remake, 9=remaster, 10=expanded, 11=port, 12=fork
    // On exclut 1=DLC, 2=expansion, 5=mod, 6=episode, 7=season
    const ALLOWED_CATS = '(0,3,8,9,10,11,12)';
    const FIELDS = 'id,name,cover.url,platforms.name,genres.name,involved_companies.company.name,involved_companies.developer,involved_companies.publisher,game_modes.name';

    let results: any[] = [];

    // Essai 1 : search par le nom normalisé
    const escaped = normalized.replace(/"/g, '\\"');
    results = await igdbPost(
      `search "${escaped}"; fields ${FIELDS}; where category = ${ALLOWED_CATS}; limit 5;`,
    );

    // Essai 2 : si rien, on cherche par where name ~ (titre exact, IGDB)
    if (!results.length && normalized !== steamName) {
      const escapedRaw = steamName.replace(/[™®©]/g, '').replace(/"/g, '\\"').trim();
      results = await igdbPost(
        `fields ${FIELDS}; where name ~ "${escapedRaw}" & category = ${ALLOWED_CATS}; limit 5;`,
      );
    }

    // Essai 3 : sans filtre catégorie (cas extrêmes)
    if (!results.length) {
      results = await igdbPost(
        `search "${escaped}"; fields ${FIELDS}; limit 3;`,
      );
    }

    if (!results.length) return null;

    // Choisir le meilleur résultat : titre le plus proche + préférence PC/Windows
    const lower = normalized.toLowerCase();
    const hasPC = (game: any) =>
      game.platforms?.some((p: any) =>
        /windows|pc \(microsoft\)/i.test(p.name ?? ''),
      ) ?? false;

    const best = results.sort((a: any, b: any) => {
      const da = levenshtein(a.name.toLowerCase(), lower);
      const db = levenshtein(b.name.toLowerCase(), lower);
      // 1) Titre le plus proche en priorité
      if (da !== db) return da - db;
      // 2) À égalité, préférer la version PC/Windows
      const aPC = hasPC(a) ? 0 : 1;
      const bPC = hasPC(b) ? 0 : 1;
      return aPC - bPC;
    })[0];

    // Garde-fou : si le meilleur titre est trop éloigné du nom Steam, on abandonne
    // (évite d'importer "Moonlight Game Streaming" comme "Moonlight" le jeu)
    const bestDist = levenshtein(best.name.toLowerCase(), lower);
    const maxAllowed = Math.max(8, Math.floor(lower.length * 0.4));
    if (bestDist > maxAllowed) return null;

    // Upsert dans la DB locale pour les requêtes futures
    const fixUrl = (url: string | null | undefined, size: string) => {
      if (!url) return null;
      const full = url.startsWith('//') ? 'https:' + url : url;
      return full.replace('t_thumb', size);
    };

    const genres = best.genres?.map((g: any) => g.name) ?? [];
    const platforms = best.platforms?.map((p: any) => p.name).join(', ') || null;
    const devCompany = best.involved_companies?.find((ic: any) => ic.developer)?.company?.name ?? null;
    const pubCompany = best.involved_companies?.find((ic: any) => ic.publisher)?.company?.name ?? null;
    const gameModes  = best.game_modes?.map((m: any) => m.name) ?? [];

    await this.prisma.game.upsert({
      where:  { id: best.id },
      update: {},
      create: {
        id:        best.id,
        title:     best.name,
        coverUrl:  fixUrl(best.cover?.url, 't_cover_big'),
        platform:  platforms,
        developer: devCompany,
        publisher: pubCompany,
        genres:    genres.length ? JSON.stringify(genres) : null,
        gameModes: gameModes.length ? JSON.stringify(gameModes) : null,
      },
    });

    return { id: best.id, title: best.name };
  }

  async importFromSteam(
    userId: string,
    steamInput: string,
  ): Promise<{ imported: number; skipped: number; notFound: number; total: number }> {
    const steamKey = process.env.STEAM_API_KEY;
    if (!steamKey) throw new BadRequestException('Steam API non configurée sur le serveur');

    // 1) Résolution du SteamID
    const steamId = await this.resolveSteamId(steamInput);

    // 2) Récupération de la bibliothèque Steam
    let steamGames: Array<{ appid: number; name: string; playtime_forever: number }> = [];
    try {
      const res = await axios.get(
        'https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/',
        {
          params: {
            key: steamKey,
            steamid: steamId,
            include_appinfo: true,
            include_played_free_games: true,
          },
          timeout: 15000,
        },
      );
      steamGames = res.data?.response?.games ?? [];
    } catch (e: any) {
      if (e?.response?.status === 403) {
        throw new BadRequestException(
          'Le profil Steam est privé. Rendez votre bibliothèque publique dans les paramètres Steam.',
        );
      }
      throw new BadRequestException('Impossible de récupérer la bibliothèque Steam.');
    }

    if (!steamGames.length) {
      throw new BadRequestException(
        'Aucun jeu trouvé. Le profil est peut-être privé ou la bibliothèque est vide.',
      );
    }

    // 3) Récupérer les jeux déjà en bibliothèque pour ne pas les dupliquer
    const existing = await this.prisma.userGame.findMany({
      where: { userId },
      select: { gameId: true },
    });
    const existingIds = new Set(existing.map((e) => e.gameId));

    // 4) Préparer le caller IGDB — même pattern que games.service.ts
    let accessToken = '';
    let tokenExpiry = 0;

    const getToken = async () => {
      if (accessToken && Date.now() < tokenExpiry) return accessToken;
      const r = await axios.post('https://id.twitch.tv/oauth2/token', null, {
        params: {
          client_id: process.env.TWITCH_CLIENT_ID,
          client_secret: process.env.TWITCH_CLIENT_SECRET,
          grant_type: 'client_credentials',
        },
      });
      accessToken = r.data.access_token;
      tokenExpiry = Date.now() + (r.data.expires_in - 300) * 1000;
      return accessToken;
    };

    const igdbPost = async (query: string): Promise<any[]> => {
      const token = await getToken();
      try {
        const r = await axios.post('https://api.igdb.com/v4/games', query, {
          headers: {
            'Client-ID': process.env.TWITCH_CLIENT_ID,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'text/plain',
            Accept: 'application/json',
          },
        });
        if (!Array.isArray(r.data)) return [];
        if (r.data[0]?.status && r.data[0]?.title) return [];
        return r.data;
      } catch {
        return [];
      }
    };

    // 5) Parcourir les jeux Steam par batch de 2 (rate limit IGDB)
    let imported = 0;
    let skipped  = 0;
    let notFound = 0;

    const BATCH = 2;
    for (let i = 0; i < steamGames.length; i += BATCH) {
      const batch = steamGames.slice(i, i + BATCH);

      await Promise.all(
        batch.map(async (sg) => {
          try {
            // Ignorer les DLC, OST, outils, etc.
            if (this.isSteamNonGame(sg.name)) {
              skipped++;
              return;
            }

            const igdbGame = await this.resolveIgdbGame(sg.name, igdbPost);

            if (!igdbGame) {
              notFound++;
              return;
            }

            if (existingIds.has(igdbGame.id)) {
              skipped++;
              return;
            }

            await this.prisma.userGame.create({
              data: {
                userId,
                gameId:   igdbGame.id,
                status:   'BACKLOG',
                playTime: sg.playtime_forever, // Steam donne des minutes
              },
            });

            existingIds.add(igdbGame.id);
            imported++;
          } catch {
            notFound++;
          }
        }),
      );

      // Pause entre batches pour respecter le rate limit IGDB
      if (i + BATCH < steamGames.length) await this.sleep(500);
    }

    // 6) Récompense gamification (fire-and-forget)
    if (imported > 0) {
      this.gamification
        .rewardLibraryAction(userId, 'status_change', { prevStatus: '', newStatus: 'BACKLOG' })
        .catch(() => {});
    }

    return { imported, skipped, notFound, total: steamGames.length };
  }

  // ─── Import CSV ───────────────────────────────────────────────────────────────

  async importFromCsv(
    userId: string,
    games: Array<{
      title: string;
      status?: string;
      rating?: number | null;
      playTime?: number; // heures → on convertit en minutes
    }>,
  ): Promise<{ imported: number; skipped: number; notFound: number; total: number }> {
    if (!games.length) throw new BadRequestException('Fichier vide ou aucun jeu détecté.');

    const VALID_STATUSES = new Set(['WISHLIST', 'BACKLOG', 'PLAYING', 'COMPLETED', 'DROPPED', 'FULL_COMPLETED']);
    const STATUS_FR: Record<string, string> = {
      'wishlist': 'WISHLIST', 'backlog': 'BACKLOG',
      'en cours': 'PLAYING',  'playing': 'PLAYING',
      'terminé': 'COMPLETED', 'termine': 'COMPLETED', 'completed': 'COMPLETED',
      'abandonné': 'DROPPED', 'abandonne': 'DROPPED', 'dropped': 'DROPPED',
      'platine': 'FULL_COMPLETED', 'full_completed': 'FULL_COMPLETED',
    };

    // Jeux déjà en bibliothèque
    const existing = await this.prisma.userGame.findMany({
      where: { userId },
      select: { gameId: true },
    });
    const existingIds = new Set(existing.map((e) => e.gameId));

    // Token IGDB local (même pattern que importFromSteam)
    let accessToken = '';
    let tokenExpiry = 0;
    const getToken = async () => {
      if (accessToken && Date.now() < tokenExpiry) return accessToken;
      const r = await axios.post('https://id.twitch.tv/oauth2/token', null, {
        params: {
          client_id: process.env.TWITCH_CLIENT_ID,
          client_secret: process.env.TWITCH_CLIENT_SECRET,
          grant_type: 'client_credentials',
        },
      });
      accessToken = r.data.access_token;
      tokenExpiry = Date.now() + (r.data.expires_in - 300) * 1000;
      return accessToken;
    };
    const igdbPost = async (query: string): Promise<any[]> => {
      const token = await getToken();
      try {
        const r = await axios.post('https://api.igdb.com/v4/games', query, {
          headers: {
            'Client-ID': process.env.TWITCH_CLIENT_ID,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'text/plain',
            Accept: 'application/json',
          },
        });
        if (!Array.isArray(r.data)) return [];
        if (r.data[0]?.status && r.data[0]?.title) return [];
        return r.data;
      } catch { return []; }
    };

    let imported = 0, skipped = 0, notFound = 0;
    const BATCH = 2;

    for (let i = 0; i < games.length; i += BATCH) {
      const batch = games.slice(i, i + BATCH);

      await Promise.all(batch.map(async (row) => {
        if (!row.title?.trim()) { notFound++; return; }
        if (this.isSteamNonGame(row.title)) { skipped++; return; }

        try {
          const igdbGame = await this.resolveIgdbGame(row.title.trim(), igdbPost);
          if (!igdbGame) { notFound++; return; }
          if (existingIds.has(igdbGame.id)) { skipped++; return; }

          // Résolution du statut
          const rawStatus = (row.status ?? '').trim().toLowerCase();
          const status = VALID_STATUSES.has(rawStatus.toUpperCase())
            ? rawStatus.toUpperCase()
            : (STATUS_FR[rawStatus] ?? 'BACKLOG');

          // Note : clamp 1-10
          const rating = row.rating != null
            ? Math.min(10, Math.max(1, Math.round(row.rating)))
            : null;

          // Temps : le CSV exporte en heures, on stocke en minutes
          const playTime = row.playTime != null && !isNaN(row.playTime)
            ? Math.round(row.playTime * 60)
            : 0;

          await this.prisma.userGame.create({
            data: { userId, gameId: igdbGame.id, status: status as any, rating, playTime },
          });

          existingIds.add(igdbGame.id);
          imported++;
        } catch { notFound++; }
      }));

      if (i + BATCH < games.length) await this.sleep(500);
    }

    if (imported > 0) {
      this.gamification
        .rewardLibraryAction(userId, 'status_change', { prevStatus: '', newStatus: 'BACKLOG' })
        .catch(() => {});
    }

    return { imported, skipped, notFound, total: games.length };
  }
}
