import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { prisma, Role } from '../../config/prisma';
import { env } from '../../config/env';
import { NotFoundError, UnauthorizedError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';
import { loginSchema } from './auth.validation';

export async function loginController(req: Request, res: Response): Promise<Response> {
  const { email, password } = loginSchema.parse(req.body);

  const user = await prisma.user.findFirst({
    where: {
      email: { equals: email, mode: 'insensitive' },
      deleted_at: null,
    },
    include: {
      profile: {
        include: {
          prodi: {
            include: { fakultas: true },
          },
        },
      },
    },
  });

  if (!user || !user.is_active) {
    throw UnauthorizedError('Email atau password salah, atau akun tidak aktif.');
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) {
    throw UnauthorizedError('Email atau password salah.');
  }

  const signOptions: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };

  const token = jwt.sign(
    {
      user_id: user.user_id,
      email: user.email,
      role: user.role,
    },
    env.JWT_SECRET,
    signOptions
  );

  const { password: _pwd, ...safeUser } = user;

  return sendSuccess(res, 'Login berhasil.', {
    token,
    user: safeUser,
  });
}

export async function meController(req: Request, res: Response): Promise<Response> {
  const user = await prisma.user.findFirst({
    where: {
      user_id: req.user!.user_id,
      deleted_at: null,
    },
    include: {
      profile: {
        include: {
          prodi: {
            include: { fakultas: true },
          },
        },
      },
    },
  });

  if (!user) {
    throw NotFoundError('Profil pengguna tidak ditemukan.');
  }

  const { password: _pwd, ...safeUser } = user;

  return sendSuccess(res, 'Berhasil mengambil profil pengguna aktif.', {
    ...safeUser,
    can_review:
      user.role === Role.LPPM ||
      user.role === Role.Reviewer ||
      user.role === Role.Admin,
  });
}
