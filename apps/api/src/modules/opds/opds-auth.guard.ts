import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { SessionUser } from '@alejandria/shared';
import { AuthService } from '../auth/auth.service';

interface OpdsRequest extends Request {
  user?: SessionUser;
}

@Injectable()
export class OpdsAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<OpdsRequest>();
    const response = context.switchToHttp().getResponse<Response>();
    const header = request.headers.authorization;

    if (!header || !/^Basic\s+/i.test(header)) {
      this.unauthorized(response);
    }

    const encoded = header!.replace(/^Basic\s+/i, '').trim();
    const decoded = Buffer.from(encoded, 'base64').toString('utf8');
    const separator = decoded.indexOf(':');

    if (separator <= 0) {
      this.unauthorized(response);
    }

    const identifier = decoded.slice(0, separator);
    const password = decoded.slice(separator + 1);
    const user = await this.authService.validateCredentials(identifier, password);

    if (!user) {
      this.unauthorized(response);
    }

    request.user = user;
    return true;
  }

  private unauthorized(response: Response): never {
    response.setHeader('WWW-Authenticate', 'Basic realm="Alejandria OPDS", charset="UTF-8"');
    throw new UnauthorizedException('Se requieren credenciales para descargar este libro');
  }
}
