import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Guard JWT optionnel : si un token valide est fourni, `req.user` est rempli.
 * Si absent ou invalide, la requête passe quand même avec `req.user = undefined`.
 */
@Injectable()
export class OptionalJwtGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }

  // Ne pas lever d'erreur si pas de token
  handleRequest(_err: any, user: any) {
    return user || null;
  }
}
