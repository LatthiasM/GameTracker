/* eslint-disable */
import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import axios from 'axios';
import { PrismaService } from '../prisma.service';

@Injectable()
export class GamesService {
  private clientId = process.env.TWITCH_CLIENT_ID;
  private clientSecret = process.env.TWITCH_CLIENT_SECRET;
  private accessToken = '';

  constructor(private prisma: PrismaService) {}

  private async getAccessToken() {
    if (this.accessToken) return this.accessToken;
    try {
      const response = await axios.post('https://id.twitch.tv/oauth2/token', null, {
        params: {
          client_id: this.clientId,
          client_secret: this.clientSecret,
          grant_type: 'client_credentials',
        },
      });
      this.accessToken = response.data.access_token;
      return this.accessToken;
    } catch (error) {
      console.error("❌ Erreur Auth:", error.message);
      throw new HttpException("Service indisponible", HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  async search(query: string) {
    const token = await this.getAccessToken();
    const cleanQuery = query.replace(/"/g, ''); 
    console.log(`🔎 Recherche Blindée : "${cleanQuery}"`);

    // On récupère rating et hypes
    const igdbQuery = `
      search "${cleanQuery}";
      fields name, cover.url, first_release_date, category, platforms.name, total_rating_count, hypes;
      limit 500;
    `;

    try {
      const response = await axios.post(
        'https://api.igdb.com/v4/games',
        igdbQuery,
        {
          headers: {
            'Client-ID': this.clientId,
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const rawGames = response.data;
      
      const finalResult = rawGames
        .filter(game => {
             // 1. BASE
             if (!game.cover || !game.first_release_date) return false;
             
             // 2. CATEGORIE
             if (game.category !== undefined && ![0, 8, 9].includes(game.category)) return false;

             // 3. PLATEFORME (Anti-Web/Mobile)
             if (game.platforms) {
               const pNames = game.platforms.map((p: any) => p.name.toLowerCase());
               if (pNames.some((n: string) => n.includes('browser'))) return false;
               
               const isMobileOnly = pNames.every((n: string) => 
                 n.includes('android') || n.includes('ios') || n.includes('mobile')
               );
               if (isMobileOnly) return false;
             } else {
               return false;
             }

             // 4. 🔥 BLACKLIST TITRES (Anti-Hacks) 🔥
             // Si le titre contient ces mots, c'est souvent une version fan-made
             const titleLower = game.name.toLowerCase();
             const junkWords = [
               'hack', 'kaizo', 'homebrew', 'translated', 'bootleg', 
               'demastered', 'randomizer', 'prototype', 'demo', 'fan game'
             ];
             if (junkWords.some(word => titleLower.includes(word))) return false;

             // 5. 🔥 LOGIQUE TEMPORELLE STRICTE 🔥
             const releaseYear = new Date(game.first_release_date * 1000).getFullYear();
             const currentYear = new Date().getFullYear();
             const ratingCount = game.total_rating_count || 0;
             const hypeCount = game.hypes || 0;

             // A. Si le jeu sort en 2024/2025 mais sur une VIEILLE console (NES, N64, GameBoy...)
             // C'EST UN HACK. Nintendo ne sort plus de jeux N64 en 2024.
             if (releaseYear >= currentYear - 1) {
                if (game.platforms) {
                  const pNames = game.platforms.map((p: any) => p.name.toLowerCase());
                  const isRetroConsole = pNames.some((n: string) => 
                    n.includes('nintendo 64') || n.includes('nes') || n.includes('game boy') || n.includes('gamecube') || n.includes('wii')
                  );
                  // Si c'est un jeu "récent" sur console "rétro", on vire (sauf si c'est un "Switch" port)
                  if (isRetroConsole && !pNames.some((n: string) => n.includes('switch') || n.includes('pc'))) {
                    return false; 
                  }
                }
             }

             // B. Popularité pour les jeux récents
             // Si le jeu est récent (>= 2023), il doit avoir un minimum de "Hype" ou de "Notes"
             // Les hacks obscurs ont souvent 0 hype.
             
                // Si personne n'attend le jeu (0 hype) et personne n'a noté (0 note) -> Poubelle
                if (ratingCount < 100 && hypeCount < 10) return false

             // C. Anti-Date future lointaine
             if (releaseYear > currentYear + 2) return false;

             return true;
        })
        .sort((a, b) => b.first_release_date - a.first_release_date)
        .map(game => ({
          id: game.id,
          name: game.name,
          category: game.category,
          releaseYear: new Date(game.first_release_date * 1000).getFullYear(),
          platforms: game.platforms ? game.platforms.map((p: any) => p.name).join(', ') : 'Multi',
          coverUrl: game.cover && game.cover.url 
            ? game.cover.url.replace('t_thumb', 't_cover_big') 
            : null
        }))
        .slice(0, 50);

      console.log(`✅ ${rawGames.length} reçus -> ${finalResult.length} gardés.`);
      return finalResult;

    } catch (error) {
      console.error("❌ Erreur IGDB:", error.response?.data || error.message);
      return [];
    }
  }

  async addToCollection(userId: string, gameData: any) {
    await this.prisma.game.upsert({
      where: { id: gameData.id },
      create: { id: gameData.id, title: gameData.name, coverUrl: gameData.coverUrl },
      update: {},
    });
    try {
      return await this.prisma.userGame.create({
        data: { userId: userId, gameId: gameData.id, status: 'BACKLOG' },
      });
    } catch (error) { if (error.code === 'P2002') throw new HttpException("Déjà ajouté", HttpStatus.CONFLICT); throw error; }
  }
  create(d: any) {} findAll() {} findOne(id: number) {} update(id: number, d: any) {} remove(id: number) {}
}