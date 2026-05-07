import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { GamificationService } from '../gamification/gamification.service';
import { NotificationsService } from '../notifications/notifications.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly gamification: GamificationService,
    private readonly notif: NotificationsService,
  ) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mon profil complet (stats + pinnedGames hydratés)' })
  getProfile(@Request() req: any) {
    return this.usersService.getProfile(req.user.id);
  }

  @Patch('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Modifier mon profil (tous champs personnalisables)' })
  updateProfile(@Request() req: any, @Body() body: UpdateProfileDto) {
    return this.usersService.updateProfile(req.user.id, body);
  }

  @Get('me/badges')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mes badges (earned + locked)' })
  getMyBadges(@Request() req: any) {
    return this.gamification.getBadges(req.user.id);
  }

  @Get('me/xp')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mon XP et niveau actuel' })
  getMyXP(@Request() req: any) {
    return this.gamification.getXPInfo(req.user.id);
  }

  @Post('me/easter-egg')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Débloquer un easter egg via code secret' })
  unlockEasterEgg(@Request() req: any, @Body('code') code: string) {
    return this.gamification.unlockEasterEgg(req.user.id, code);
  }

  @Patch('me/pinned-badges')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Mettre à jour mes badges épinglés (max 5, doivent être gagnés)' })
  updatePinnedBadges(@Request() req: any, @Body('badgeIds') badgeIds: string[]) {
    return this.usersService.updatePinnedBadges(req.user.id, badgeIds ?? []);
  }

  // ─── Notifications ───────────────────────────────────────────────────────

  @Get('me/notifications')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Notifications non lues' })
  getNotifications(@Request() req: any) {
    return this.notif.getUnread(req.user.id);
  }

  @Get('me/notifications/count')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Nombre de notifications non lues' })
  async countNotifications(@Request() req: any) {
    const count = await this.notif.countUnread(req.user.id);
    return { count };
  }

  @Patch('me/notifications/read')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Marquer des notifications comme lues (body: { ids? })' })
  markRead(@Request() req: any, @Body() body: { ids?: string[] }) {
    return this.notif.markRead(req.user.id, body.ids);
  }

  @Get('search')
  @ApiOperation({ summary: 'Recherche de joueurs publics par username/displayName' })
  searchUsers(@Query('q') q: string) {
    return this.usersService.searchUsers(q ?? '');
  }

  /**
   * Profil public d'un utilisateur. Refuse l'accès si isPublic=false.
   * (Le propriétaire utilise /users/me pour voir son propre profil privé.)
   */
  @Get(':username')
  @ApiOperation({ summary: 'Profil public d\'un utilisateur (respecte isPublic)' })
  getPublicProfile(@Param('username') username: string) {
    return this.usersService.getPublicProfile(username, null);
  }
}
