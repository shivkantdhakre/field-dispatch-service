import { UserRole } from '@prisma/client';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface JwtPayload {
  sub: string;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
}
