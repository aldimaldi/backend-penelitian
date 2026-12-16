import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma, Prisma, Role } from '../../config/prisma';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import {
  getPagination,
  toOptionalString,
  toOptionalUuid,
} from '../../utils/parse.helper';
import { sendSuccess } from '../../utils/response';
import { revokeAllUserSessions } from '../../utils/session.store';
import { createUserSchema, updateUserSchema } from './users.validation';

function sanitizeUser<T extends { password?: string }>(user: T): Omit<T, 'password'> {
  const { password: _pwd, ...rest } = user;
  return rest;
}

const profileWithProdiInclude = {
  include: {
    prodi: {
      include: { fakultas: true },
    },
  },
} satisfies Prisma.UserProfileDefaultArgs;

async function assertProdiExists(prodiId: string | null | undefined): Promise<string | null> {
  const cleanId = toOptionalString(prodiId) ?? null;
  if (!cleanId) return null;

  const found = await prisma.prodi.findUnique({ where: { prodi_id: cleanId } });
  if (!found) {
    throw BadRequestError('Program studi tidak ditemukan.');
  }
  return found.prodi_id;
}

/**
 * GET /api/users/dosen
 * Hanya mengembalikan akun aktif ber-role Dosen beserta relasi Prodi & Fakultas.
 */
export async function listDosenOptions(req: Request, res: Response): Promise<Response> {
  const search = toOptionalString(req.query.search);
  const prodiId = toOptionalUuid(req.query.prodi_id, 'prodi_id');
  const fakultasId = toOptionalUuid(req.query.fakultas_id, 'fakultas_id');

  const where: Prisma.UserWhereInput = {
    role: Role.Dosen,
    is_active: true,
    deleted_at: null,
    ...(prodiId ? { profile: { prodi_id: prodiId } } : {}),
    ...(fakultasId ? { profile: { prodi: { fakultas_id: fakultasId } } } : {}),
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { nidn: { contains: search, mode: 'insensitive' } },
            { profile: { nama_lengkap: { contains: search, mode: 'insensitive' } } },
            { profile: { prodi: { nama_prodi: { contains: search, mode: 'insensitive' } } } },
            {
              profile: {
                prodi: {
                  fakultas: { nama_fakultas: { contains: search, mode: 'insensitive' } },
                },
              },
            },
          ],
        }
      : {}),
  };

  const dosenList = await prisma.user.findMany({
    where,
    select: {
      user_id: true,
      email: true,
      role: true,
      nidn: true,
      profile: {
        select: {
          nama_lengkap: true,
          nip: true,
          instansi: true,
          jabatan_fungsional: true,
          prodi_id: true,
          prodi: {
            include: { fakultas: true },
          },
        },
      },
    },
    orderBy: {
      profile: { nama_lengkap: 'asc' },
    },
  });

  return sendSuccess(res, 'Data dosen berhasil dimuat.', dosenList);
}

/**
 * GET /api/users/mahasiswa
 * Hanya mengembalikan akun aktif ber-role Mahasiswa beserta relasi Prodi & Fakultas.
 */
export async function listMahasiswaOptions(req: Request, res: Response): Promise<Response> {
  const search = toOptionalString(req.query.search);
  const prodiId = toOptionalUuid(req.query.prodi_id, 'prodi_id');
  const fakultasId = toOptionalUuid(req.query.fakultas_id, 'fakultas_id');

  const where: Prisma.UserWhereInput = {
    role: Role.Mahasiswa,
    is_active: true,
    deleted_at: null,
    ...(prodiId ? { profile: { prodi_id: prodiId } } : {}),
    ...(fakultasId ? { profile: { prodi: { fakultas_id: fakultasId } } } : {}),
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { npm: { contains: search, mode: 'insensitive' } },
            { profile: { nama_lengkap: { contains: search, mode: 'insensitive' } } },
            { profile: { prodi: { nama_prodi: { contains: search, mode: 'insensitive' } } } },
            {
              profile: {
                prodi: {
                  fakultas: { nama_fakultas: { contains: search, mode: 'insensitive' } },
                },
              },
            },
          ],
        }
      : {}),
  };

  const mhsList = await prisma.user.findMany({
    where,
    select: {
      user_id: true,
      email: true,
      role: true,
      npm: true,
      profile: {
        select: {
          nama_lengkap: true,
          instansi: true,
          prodi_id: true,
          prodi: {
            include: { fakultas: true },
          },
        },
      },
    },
    orderBy: {
      profile: { nama_lengkap: 'asc' },
    },
  });

  return sendSuccess(res, 'Data mahasiswa berhasil dimuat.', mhsList);
}

/**
 * GET /api/users/reviewers
 * Daftar seluruh akun aktif dengan role `Reviewer`.
 */
export async function listReviewers(req: Request, res: Response): Promise<Response> {
  const search = toOptionalString(req.query.search);

  const where: Prisma.UserWhereInput = {
    role: Role.Reviewer,
    is_active: true,
    deleted_at: null,
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { profile: { nama_lengkap: { contains: search, mode: 'insensitive' } } },
            { profile: { instansi: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const reviewers = await prisma.user.findMany({
    where,
    select: {
      user_id: true,
      email: true,
      role: true,
      profile: {
        select: {
          nama_lengkap: true,
          instansi: true,
          jabatan_fungsional: true,
          prodi_id: true,
          prodi: {
            include: { fakultas: true },
          },
        },
      },
    },
    orderBy: { created_at: 'desc' },
  });

  return sendSuccess(res, 'Data penilai berhasil dimuat.', reviewers);
}

/**
 * GET /api/admin/users
 */
export async function adminListUsers(req: Request, res: Response): Promise<Response> {
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>);
  const roleFilter = toOptionalString(req.query.role) as Role | null | undefined;
  const search = toOptionalString(req.query.search);
  const prodiId = toOptionalUuid(req.query.prodi_id, 'prodi_id');
  const fakultasId = toOptionalUuid(req.query.fakultas_id, 'fakultas_id');

  if (roleFilter && !Object.values(Role).includes(roleFilter)) {
    throw BadRequestError('Parameter penyaringan tidak valid.');
  }

  const where: Prisma.UserWhereInput = {
    deleted_at: null,
    ...(roleFilter ? { role: roleFilter } : {}),
    ...(prodiId ? { profile: { prodi_id: prodiId } } : {}),
    ...(fakultasId ? { profile: { prodi: { fakultas_id: fakultasId } } } : {}),
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { nidn: { contains: search, mode: 'insensitive' } },
            { npm: { contains: search, mode: 'insensitive' } },
            { profile: { nama_lengkap: { contains: search, mode: 'insensitive' } } },
            { profile: { instansi: { contains: search, mode: 'insensitive' } } },
            { profile: { prodi: { nama_prodi: { contains: search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      include: { profile: profileWithProdiInclude },
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  return sendSuccess(
    res,
    'Daftar pengguna berhasil dimuat.',
    users.map(sanitizeUser),
    200,
    {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit),
    }
  );
}

/**
 * GET /api/admin/users/:userId
 */
export async function adminGetUserDetail(req: Request, res: Response): Promise<Response> {
  const { userId } = req.params;
  const user = await prisma.user.findFirst({
    where: { user_id: userId, deleted_at: null },
    include: { profile: profileWithProdiInclude },
  });

  if (!user) {
    throw NotFoundError('Pengguna tidak ditemukan.');
  }

  return sendSuccess(res, 'Detail pengguna berhasil dimuat.', sanitizeUser(user));
}

/**
 * POST /api/admin/users
 * Membuat akun Admin, LPPM, Reviewer, Dosen, atau Mahasiswa.
 */
export async function adminCreateUser(req: Request, res: Response): Promise<Response> {
  const input = createUserSchema.parse(req.body);

  const existingEmail = await prisma.user.findFirst({
    where: { email: { equals: input.email, mode: 'insensitive' } },
  });
  if (existingEmail) {
    throw ConflictError('Alamat email sudah terdaftar.');
  }

  const nidnClean = toOptionalString(input.nidn) ?? null;
  const npmClean = toOptionalString(input.npm) ?? null;

  if (nidnClean) {
    const existingNidn = await prisma.user.findFirst({ where: { nidn: nidnClean } });
    if (existingNidn) {
      throw ConflictError('NIDN sudah terdaftar.');
    }
  }

  if (npmClean) {
    const existingNpm = await prisma.user.findFirst({ where: { npm: npmClean } });
    if (existingNpm) {
      throw ConflictError('NPM sudah terdaftar.');
    }
  }

  const validProdiId = await assertProdiExists(input.prodi_id);
  const hashedPassword = await bcrypt.hash(input.password, 10);

  const created = await prisma.$transaction(async (tx) => {
    return tx.user.create({
      data: {
        email: input.email,
        password: hashedPassword,
        role: input.role,
        nidn: nidnClean,
        npm: npmClean,
        is_active: input.is_active ?? true,
        profile: {
          create: {
            prodi_id: validProdiId,
            nama_lengkap: input.nama_lengkap,
            jenkel: input.jenkel ?? null,
            nik: toOptionalString(input.nik) ?? null,
            nip: toOptionalString(input.nip) ?? null,
            no_hp: toOptionalString(input.no_hp) ?? null,
            instansi: toOptionalString(input.instansi) ?? null,
            jabatan_fungsional: toOptionalString(input.jabatan_fungsional) ?? null,
            point_penelitian: 0,
          },
        },
      },
      include: { profile: profileWithProdiInclude },
    });
  });

  return sendSuccess(
    res,
    'Akun pengguna berhasil dibuat.',
    sanitizeUser(created),
    201
  );
}

/**
 * PUT / PATCH /api/admin/users/:userId
 */
export async function adminUpdateUser(req: Request, res: Response): Promise<Response> {
  const { userId } = req.params;
  const input = updateUserSchema.parse(req.body);

  const existing = await prisma.user.findFirst({
    where: { user_id: userId, deleted_at: null },
    include: { profile: true },
  });

  if (!existing) {
    throw NotFoundError('Pengguna tidak ditemukan.');
  }

  let nextProdiId: string | null | undefined = undefined;
  if (input.prodi_id !== undefined) {
    nextProdiId = await assertProdiExists(input.prodi_id);
  }

  const hashedPassword = input.password
    ? await bcrypt.hash(input.password, 10)
    : undefined;

  const updated = await prisma.$transaction(async (tx) => {
    return tx.user.update({
      where: { user_id: userId },
      data: {
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(hashedPassword ? { password: hashedPassword } : {}),
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.nidn !== undefined ? { nidn: toOptionalString(input.nidn) ?? null } : {}),
        ...(input.npm !== undefined ? { npm: toOptionalString(input.npm) ?? null } : {}),
        ...(input.is_active !== undefined ? { is_active: input.is_active } : {}),
        profile: {
          upsert: {
            create: {
              prodi_id: nextProdiId ?? null,
              nama_lengkap: input.nama_lengkap || existing.profile?.nama_lengkap || existing.email,
              jenkel: input.jenkel ?? null,
              nik: toOptionalString(input.nik) ?? null,
              nip: toOptionalString(input.nip) ?? null,
              no_hp: toOptionalString(input.no_hp) ?? null,
              instansi: toOptionalString(input.instansi) ?? null,
              jabatan_fungsional: toOptionalString(input.jabatan_fungsional) ?? null,
            },
            update: {
              ...(nextProdiId !== undefined ? { prodi_id: nextProdiId } : {}),
              ...(input.nama_lengkap !== undefined ? { nama_lengkap: input.nama_lengkap } : {}),
              ...(input.jenkel !== undefined ? { jenkel: input.jenkel } : {}),
              ...(input.nik !== undefined ? { nik: toOptionalString(input.nik) ?? null } : {}),
              ...(input.nip !== undefined ? { nip: toOptionalString(input.nip) ?? null } : {}),
              ...(input.no_hp !== undefined ? { no_hp: toOptionalString(input.no_hp) ?? null } : {}),
              ...(input.instansi !== undefined
                ? { instansi: toOptionalString(input.instansi) ?? null }
                : {}),
              ...(input.jabatan_fungsional !== undefined
                ? { jabatan_fungsional: toOptionalString(input.jabatan_fungsional) ?? null }
                : {}),
            },
          },
        },
      },
      include: { profile: profileWithProdiInclude },
    });
  });

  if (input.is_active === false) {
    revokeAllUserSessions(userId);
  }

  return sendSuccess(res, 'Data pengguna berhasil diperbarui.', sanitizeUser(updated));
}

/**
 * DELETE /api/admin/users/:userId
 */
export async function adminDeleteUser(req: Request, res: Response): Promise<Response> {
  const { userId } = req.params;

  if (req.user?.user_id === userId) {
    throw BadRequestError('Tidak dapat menonaktifkan akun yang sedang digunakan.');
  }

  const targetUser = await prisma.user.findFirst({
    where: { user_id: userId, deleted_at: null },
  });

  if (!targetUser) {
    throw NotFoundError('Pengguna tidak ditemukan.');
  }

  await prisma.user.update({
    where: { user_id: userId },
    data: {
      is_active: false,
      deleted_at: new Date(),
    },
  });

  revokeAllUserSessions(userId);

  return sendSuccess(res, 'Akun pengguna berhasil dinonaktifkan.', { user_id: userId });
}
