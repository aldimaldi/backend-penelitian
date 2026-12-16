import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma, Role } from '../config/prisma';
import { env } from '../config/env';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';
import { isSessionActive } from '../utils/session.store';

export interface AuthUser {
  user_id: string;
  email: string;
  role: Role;
  nidn: string | null;
  npm: string | null;
  nama_lengkap: string;
  session_id: string;
}

export interface JwtPayloadData {
  user_id: string;
  email: string;
  role: Role;
  session_id?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw UnauthorizedError('Sesi tidak ditemukan. Silakan masuk terlebih dahulu.');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw UnauthorizedError('Sesi tidak ditemukan. Silakan masuk terlebih dahulu.');
    }

    let decoded: JwtPayloadData;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayloadData;
    } catch {
      throw UnauthorizedError('Sesi telah berakhir atau tidak valid. Silakan masuk kembali.');
    }

    if (!decoded.session_id || !isSessionActive(decoded.session_id, decoded.user_id)) {
      throw UnauthorizedError('Sesi telah berakhir atau tidak valid. Silakan masuk kembali.');
    }

    const dbUser = await prisma.user.findFirst({
      where: {
        user_id: decoded.user_id,
        deleted_at: null,
        is_active: true,
      },
      include: {
        profile: {
          select: { nama_lengkap: true },
        },
      },
    });

    if (!dbUser) {
      throw UnauthorizedError('Sesi telah berakhir atau tidak valid. Silakan masuk kembali.');
    }

    req.user = {
      user_id: dbUser.user_id,
      email: dbUser.email,
      role: dbUser.role,
      nidn: dbUser.nidn,
      npm: dbUser.npm,
      nama_lengkap: dbUser.profile?.nama_lengkap || dbUser.email,
      session_id: decoded.session_id,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authorizeRoles(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(UnauthorizedError());
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(ForbiddenError());
    }
    next();
  };
}

export function canReview(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    return next(UnauthorizedError());
  }

  const allowed =
    req.user.role === Role.LPPM ||
    req.user.role === Role.Reviewer ||
    req.user.role === Role.Admin;

  if (!allowed) {
    return next(ForbiddenError());
  }

  next();
}

export function guardPenelitianMutation(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    return next(UnauthorizedError());
  }

  if (req.user.role !== Role.Dosen && req.user.role !== Role.Admin) {
    return next(ForbiddenError());
  }

  next();
}

export function guardKaryaMutation(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    return next(UnauthorizedError());
  }

  if (
    req.user.role !== Role.Dosen &&
    req.user.role !== Role.Mahasiswa &&
    req.user.role !== Role.Admin
  ) {
    return next(ForbiddenError());
  }

  next();
}
