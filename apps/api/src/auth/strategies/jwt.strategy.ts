import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AppEnvConfig } from '../../common/config/env.config';
import { UsersService } from '../../users/users.service';
import type { JwtPayload, SafeUser } from '../types/authenticated-user';

export const JWT_ISSUER = 'field-service-dispatch-api';
export const JWT_AUDIENCE = 'field-service-dispatch-bff';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService<AppEnvConfig, true>,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_ACCESS_SECRET', { infer: true }),
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload): Promise<SafeUser> {
    if (!payload?.sub || typeof payload.sub !== 'string') {
      throw new UnauthorizedException('Invalid authentication token');
    }

    const user = await this.usersService.findActiveById(payload.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedException(
        'Authentication is invalid or account is disabled',
      );
    }

    return this.usersService.toSafeUser(user);
  }
}
