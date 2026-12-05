import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { verify } from 'argon2';
import type { CookieOptions } from 'express';
import type { SessionUser, ThemeId } from '@alejandria/shared';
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
    const user = await this.validateCredentials(identifier, password);
    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      username: user.username,
      role: user.role,
    });

    return { accessToken, user };
  }

  async validateCredentials(identifier: string, password: string): Promise<SessionUser | null> {
    const user = await this.usersService.findByIdentifier(identifier);
    if (!user) {
      return null;
    }

    const valid = await verify(user.passwordHash, password).catch(() => false);
    return valid ? toSessionUser(user) : null;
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

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.usersService.findWithPasswordById(userId);
    if (!user) {
      throw new UnauthorizedException('Sesión no válida');
    }

    const valid = await verify(user.passwordHash, currentPassword).catch(() => false);
    if (!valid) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }

    await this.usersService.update(user.id, { password: newPassword });
  }

  async updateTheme(userId: string, theme: ThemeId): Promise<SessionUser> {
    return this.usersService.updateTheme(userId, theme);
  }
}
