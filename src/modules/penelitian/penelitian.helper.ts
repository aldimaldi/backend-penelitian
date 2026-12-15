import { prisma, Prisma, Role } from '../../config/prisma';
import { BadRequestError } from '../../utils/errors';
import { parseJsonField, toBoolean, toOptionalString } from '../../utils/parse.helper';

export interface IncomingAnggotaPenelitian {
  user_id?: string | null;
  ext_id?: string | null;
  peran?: string;
  status?: boolean | string | number;
}

export interface NormalizedAnggotaPenelitian {
  user_id: string | null;
  ext_id: string | null;
  peran: 'ketua' | 'anggota';
  status: boolean;
}

export async function parseAndValidateAnggotaPenelitian(
  rawAnggota: unknown,
  creatorUser: { user_id: string; role: Role },
  isCreate: boolean
): Promise<NormalizedAnggotaPenelitian[] | undefined> {
  if (rawAnggota === undefined || rawAnggota === null || rawAnggota === '') {
    if (!isCreate) return undefined;
    if (creatorUser.role === Role.Dosen) {
      return [
        {
          user_id: creatorUser.user_id,
          ext_id: null,
          peran: 'ketua',
          status: true,
        },
      ];
    }
    throw BadRequestError("Field 'anggota' wajib diisi minimal 1 Ketua Penelitian.");
  }

  const parsed = parseJsonField<unknown>(rawAnggota, 'anggota');
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw BadRequestError("Field 'anggota' harus berupa array tidak kosong.");
  }

  const items = parsed as IncomingAnggotaPenelitian[];
  const normalized: NormalizedAnggotaPenelitian[] = [];
  const seenInternalIds = new Set<string>();
  const seenExtIds = new Set<string>();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const userId = toOptionalString(item.user_id) ?? null;
    const extId = toOptionalString(item.ext_id) ?? null;

    if ((!userId && !extId) || (userId && extId)) {
      throw BadRequestError(
        `Anggota ke-${i + 1}: wajib mengisi salah satu antara 'user_id' (internal) atau 'ext_id' (eksternal).`
      );
    }

    const peranLower = (item.peran || 'anggota').toString().trim().toLowerCase();
    if (peranLower !== 'ketua' && peranLower !== 'anggota') {
      throw BadRequestError(
        `Anggota ke-${i + 1}: 'peran' hanya boleh bernilai 'ketua' atau 'anggota'.`
      );
    }

    if (userId) {
      if (seenInternalIds.has(userId)) {
        throw BadRequestError(`Anggota internal '${userId}' tercantum lebih dari satu kali.`);
      }
      seenInternalIds.add(userId);
    }

    if (extId) {
      if (seenExtIds.has(extId)) {
        throw BadRequestError(`Kolaborator eksternal '${extId}' tercantum lebih dari satu kali.`);
      }
      seenExtIds.add(extId);
    }

    normalized.push({
      user_id: userId,
      ext_id: extId,
      peran: peranLower as 'ketua' | 'anggota',
      status: toBoolean(item.status, true),
    });
  }

  // Validasi user_id internal hanya Dosen atau Mahasiswa aktif
  if (seenInternalIds.size > 0) {
    const users = await prisma.user.findMany({
      where: {
        user_id: { in: Array.from(seenInternalIds) },
        deleted_at: null,
        is_active: true,
      },
      select: { user_id: true, role: true },
    });

    const userMap = new Map(users.map((u) => [u.user_id, u.role]));
    for (const member of normalized) {
      if (!member.user_id) continue;
      const memberRole = userMap.get(member.user_id);
      if (!memberRole) {
        throw BadRequestError(
          `Anggota internal dengan user_id '${member.user_id}' tidak ditemukan atau tidak aktif.`
        );
      }
      if (memberRole !== Role.Dosen && memberRole !== Role.Mahasiswa) {
        throw BadRequestError(
          `Akun dengan role '${memberRole}' tidak dapat dijadikan anggota penelitian internal (hanya Dosen atau Mahasiswa).`
        );
      }
      if (memberRole === Role.Mahasiswa && member.peran === 'ketua') {
        throw BadRequestError(
          'Mahasiswa hanya dapat ditambahkan sebagai anggota penelitian, bukan ketua.'
        );
      }
    }
  }

  // Validasi ext_id ada di kolab_external
  if (seenExtIds.size > 0) {
    const extCount = await prisma.kolaboratorExternal.count({
      where: { ext_id: { in: Array.from(seenExtIds) } },
    });
    if (extCount !== seenExtIds.size) {
      throw BadRequestError('Salah satu ext_id kolaborator eksternal tidak ditemukan.');
    }
  }

  const ketuaCount = normalized.filter((a) => a.peran === 'ketua').length;
  if (ketuaCount === 0) {
    throw BadRequestError("Minimal harus terdapat 1 anggota dengan peran 'ketua'.");
  }
  if (ketuaCount > 1) {
    throw BadRequestError("Maksimal hanya boleh terdapat 1 Ketua Penelitian ('ketua').");
  }

  return normalized;
}

export const penelitianInclude = {
  creator: {
    select: {
      user_id: true,
      email: true,
      role: true,
      nidn: true,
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
  },
  verified_by: {
    select: {
      user_id: true,
      email: true,
      role: true,
      profile: {
        select: { nama_lengkap: true, instansi: true },
      },
    },
  },
  kelompok_bidang: true,
  skim: true,
  anggota: {
    include: {
      user: {
        select: {
          user_id: true,
          email: true,
          role: true,
          nidn: true,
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
      },
      external: true,
    },
  },
  dokumen: {
    include: {
      jenis_dokumen: true,
    },
    orderBy: { created_at: 'asc' as const },
  },
  review_logs: {
    include: {
      reviewer: {
        select: {
          user_id: true,
          email: true,
          role: true,
          profile: {
            select: { nama_lengkap: true, instansi: true },
          },
        },
      },
    },
    orderBy: { created_at: 'desc' as const },
  },
} satisfies Prisma.PenelitianInclude;
