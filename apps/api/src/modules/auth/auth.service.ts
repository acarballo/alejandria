import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { verify } from 'argon2';
import type { CookieOptions } from 'express';
import type { SessionUser } from '@alejandria/shared';
import { UsersService } from '../users/users.service';
import { toSessionUser } from '../users/user.mapper';

export interface LoginResult {
  accessToken: string;
  user: SessionUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(identifier: string, password: string): Promise<LoginResult> {
    const user = await this.usersService.findByIdentifier(identifier);
    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const valid = await verify(user.passwordHash, password).catch(() => false);
    if (!valid) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      username: user.username,
      role: user.role,
    });

    return { accessToken, user: toSessionUser(user) };
  }

  cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get<string>('COOKIE_SECURE') === 'true',
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    };
  }
}
