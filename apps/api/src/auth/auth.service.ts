import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { UsersService } from '../users/users.service';
import type { LoginDto } from './dto/login.dto';
import type { JwtPayload, SafeUser } from './types/authenticated-user';

export interface LoginResult {
  accessToken: string;
  user: SafeUser;
}

@Injectable()
export class AuthService {
  private dummyHashPromise: Promise<string> | null = null;

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto): Promise<LoginResult> {
    const candidate = await this.usersService.findAuthCandidateByEmail(
      dto.email,
    );

    if (!candidate) {
      const dummyHash = await this.getDummyHash();
      await argon2.verify(dummyHash, dto.password).catch(() => false);
      throw new UnauthorizedException(
        'Invalid email or password, or account is disabled',
      );
    }

    const passwordMatches = await argon2
      .verify(candidate.passwordHash, dto.password)
      .catch(() => false);

    if (!passwordMatches || !candidate.isActive) {
      throw new UnauthorizedException(
        'Invalid email or password, or account is disabled',
      );
    }

    const payload: JwtPayload = { sub: candidate.id };
    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      user: this.usersService.toSafeUser(candidate),
    };
  }

  private getDummyHash(): Promise<string> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = argon2.hash('timing-normalization-placeholder', {
        type: argon2.argon2id,
      });
    }
    return this.dummyHashPromise;
  }
}
