import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma, Role } from '../config/prisma';
import { env } from '../config/env';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export interface AuthUser {
  user_id: string;
  email: string;
  role: Role;
  nidn: string | null;
  npm: string | null;
  nama_lengkap: string;
}

export interface JwtPayloadData {
  user_id: string;
  email: string;
  role: Role;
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
      throw UnauthorizedError('Token autentikasi (Bearer Token) wajib disertakan.');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw UnauthorizedError('Token autentikasi kosong.');
    }

    let decoded: JwtPayloadData;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET) as JwtPayloadData;
    } catch {
      throw UnauthorizedError('Token autentikasi tidak valid atau telah kedaluwarsa.');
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
      throw UnauthorizedError('Akun pengguna tidak aktif atau tidak ditemukan.');
    }

    req.user = {
      user_id: dbUser.user_id,
      email: dbUser.email,
      role: dbUser.role,
      nidn: dbUser.nidn,
      npm: dbUser.npm,
      nama_lengkap: dbUser.profile?.nama_lengkap || dbUser.email,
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
      return next(
        ForbiddenError(
          `Akses ditolak. Endpoint ini hanya diizinkan untuk role: ${allowedRoles.join(', ')}.`
        )
      );
    }
    next();
  };
}

/**
 * Guard untuk LPPM, Reviewer (role murni), dan Admin.
 */
export function canReview(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    return next(UnauthorizedError());
  }

  const allowed =
    req.user.role === Role.LPPM ||
    req.user.role === Role.Reviewer ||
    req.user.role === Role.Admin;

  if (!allowed) {
    return next(
      ForbiddenError(
        'Akses ditolak. Hanya LPPM, Reviewer, atau Admin yang dapat mengakses fitur review & validasi.'
      )
    );
  }

  next();
}

/**
 * Guard mutasi modul Penelitian:
 * - Mahasiswa ditolak eksplisit 403 dengan pesan read-only.
 * - Hanya Dosen dan Admin yang boleh melakukan mutasi pada endpoint Penelitian.
 */
export function guardPenelitianMutation(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    return next(UnauthorizedError());
  }

  if (req.user.role === Role.Mahasiswa) {
    return next(
      ForbiddenError('Mahasiswa hanya memiliki akses lihat (read-only) pada modul Penelitian.')
    );
  }

  if (req.user.role !== Role.Dosen && req.user.role !== Role.Admin) {
    return next(
      ForbiddenError('Hanya Dosen dan Admin yang dapat menambah atau mengelola data Penelitian.')
    );
  }

  next();
}

/**
 * Guard mutasi modul Publikasi Karya & HKI:
 * - Diizinkan untuk Dosen, Mahasiswa, dan Admin (LPPM & Reviewer hanya mereview melalui /api/review).
 */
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
    return next(
      ForbiddenError(
        'Hanya Dosen, Mahasiswa, atau Admin yang dapat menambah atau mengelola Publikasi Karya & HKI.'
      )
    );
  }

  next();
}
