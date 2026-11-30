import { Injectable } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { SafeUser } from '../auth/types/authenticated-user';
import { PrismaService } from '../prisma/prisma.service';

export interface AuthUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
}

export interface ActiveUserRecord extends SafeUser {
  isActive: boolean;
}

export interface ActiveTechnicianSummary {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async findAuthCandidateByEmail(
    email: string,
  ): Promise<AuthUserRecord | null> {
    const normalizedEmail = this.normalizeEmail(email);
    return this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true,
      },
    });
  }

  async findActiveById(id: string): Promise<ActiveUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });
  }

  async listActiveTechnicians(): Promise<ActiveTechnicianSummary[]> {
    return this.prisma.user.findMany({
      where: {
        role: UserRole.TECHNICIAN,
        isActive: true,
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
      },
    });
  }

  toSafeUser(user: Pick<SafeUser, 'id' | 'name' | 'email' | 'role'>): SafeUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  }
}
