import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, User, UserRole } from '../../generated/prisma/client';
import { hash } from 'argon2';
import type { SessionUser, ThemeId } from '@alejandria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { toSessionUser } from './user.mapper';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService implements OnApplicationBootstrap {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const count = await this.prisma.user.count();
    if (count > 0) {
      return;
    }

    const email = this.config.get<string>('ADMIN_EMAIL') ?? 'admin@alejandria.local';
    const username = this.config.get<string>('ADMIN_USERNAME') ?? 'admin';
    const password = this.config.get<string>('ADMIN_PASSWORD') ?? 'admin1234';

    await this.create({ email, username, password, role: UserRole.ADMIN });
    console.log(
      `Usuario administrador inicial creado: ${email}. Cambia la contraseña cuanto antes.`,
    );
  }

  async findById(id: string): Promise<SessionUser | null> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    return user ? toSessionUser(user) : null;
  }

  async findWithPasswordById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async updateTheme(id: string, theme: ThemeId): Promise<SessionUser> {
    const user = await this.prisma.user.update({
      where: { id },
      data: { theme },
    });

    return toSessionUser(user);
  }

  async findByIdentifier(identifier: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: {
        OR: [{ email: identifier }, { username: identifier }],
      },
    });
  }

  async findAll(): Promise<SessionUser[]> {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
    });
    return users.map(toSessionUser);
  }

  async create(dto: CreateUserDto): Promise<SessionUser> {
    const passwordHash = await hash(dto.password);

    try {
      const user = await this.prisma.user.create({
        data: {
          email: dto.email.toLowerCase(),
          username: dto.username,
          passwordHash,
          role: dto.role ?? UserRole.READER,
          canUpload: dto.canUpload ?? false,
        },
      });
      return toSessionUser(user);
    } catch (error) {
      this.handleUniqueError(error);
      throw error;
    }
  }

  async update(id: string, dto: UpdateUserDto): Promise<SessionUser> {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.email !== undefined) data.email = dto.email.toLowerCase();
    if (dto.username !== undefined) data.username = dto.username;
    if (dto.role !== undefined) data.role = dto.role;
    if (dto.canUpload !== undefined) data.canUpload = dto.canUpload;
    if (dto.password !== undefined) data.passwordHash = await hash(dto.password);

    try {
      const user = await this.prisma.user.update({ where: { id }, data });
      return toSessionUser(user);
    } catch (error) {
      this.handleUniqueError(error);
      throw error;
    }
  }

  async remove(id: string, currentUserId: string): Promise<void> {
    if (id === currentUserId) {
      throw new BadRequestException('No puedes eliminar tu propio usuario');
    }

    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Usuario no encontrado');
    }

    await this.prisma.user.delete({ where: { id } });
  }

  private handleUniqueError(error: unknown): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('Ya existe un usuario con ese email o nombre de usuario');
    }
  }
}
