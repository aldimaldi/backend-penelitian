import { ModulCapaian, prisma, Prisma, Role } from '../../config/prisma';
import { BadRequestError } from '../../utils/errors';
import {
  parseJsonField,
  toBoolean,
  toOptionalInt,
  toOptionalString,
} from '../../utils/parse.helper';

export interface IncomingPenulisItem {
  user_id?: string | null;
  ext_id?: string | null;
  urutan?: number | string;
  afiliasi?: string | null;
  peran?: string;
  correspond?: boolean | string | number;
}

export interface NormalizedPenulisItem {
  user_id: string | null;
  ext_id: string | null;
  urutan: number;
  afiliasi: string | null;
  peran: string;
  correspond: boolean;
}

const ALLOWED_PERAN_MAP: Record<string, string> = {
  penulis: 'Penulis',
  editor: 'Editor',
  penerjemah: 'Penerjemah',
  'penemu/inventor': 'Penemu/Inventor',
  penemu: 'Penemu/Inventor',
  inventor: 'Penemu/Inventor',
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function resolveKategoriCapaianId(
  rawCapaianId: unknown,
  targetModul: 'PUBLIKASI' | 'HKI'
): Promise<string | null> {
  const cleanId = toOptionalString(rawCapaianId) ?? null;
  if (!cleanId) return null;

  if (!UUID_REGEX.test(cleanId)) {
    throw BadRequestError("Format 'kategori_capaian_id' harus berupa UUID valid dari master kategori capaian.");
  }

  const capaian = await prisma.kategoriCapaian.findUnique({
    where: { capaian_id: cleanId },
  });

  if (!capaian || !capaian.is_active) {
    throw BadRequestError('Master kategori capaian tidak ditemukan atau sedang tidak aktif.');
  }

  const expectedModul =
    targetModul === 'PUBLIKASI' ? ModulCapaian.PUBLIKASI : ModulCapaian.HKI;
  if (capaian.modul !== ModulCapaian.SEMUA && capaian.modul !== expectedModul) {
    throw BadRequestError(
      `Kategori capaian '${capaian.nama_capaian}' hanya diperuntukkan bagi modul '${capaian.modul}', bukan '${targetModul}'.`
    );
  }

  return capaian.capaian_id;
}

export async function parseAndValidatePenulis(
  rawPenulis: unknown,
  creatorUser: { user_id: string; role: Role },
  isCreate: boolean,
  defaultPeran: 'Penulis' | 'Penemu/Inventor'
): Promise<NormalizedPenulisItem[] | undefined> {
  if (rawPenulis === undefined || rawPenulis === null || rawPenulis === '') {
    if (!isCreate) return undefined;
    if (creatorUser.role === Role.Dosen || creatorUser.role === Role.Mahasiswa) {
      return [
        {
          user_id: creatorUser.user_id,
          ext_id: null,
          urutan: 1,
          afiliasi: null,
          peran: defaultPeran,
          correspond: true,
        },
      ];
    }
    throw BadRequestError("Field 'penulis' wajib diisi minimal 1 penulis.");
  }

  const parsed = parseJsonField<unknown>(rawPenulis, 'penulis');
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw BadRequestError("Field 'penulis' harus berupa array tidak kosong.");
  }

  const items = parsed as IncomingPenulisItem[];
  const normalized: NormalizedPenulisItem[] = [];
  const seenInternalIds = new Set<string>();
  const seenExtIds = new Set<string>();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const userId = toOptionalString(item.user_id) ?? null;
    const extId = toOptionalString(item.ext_id) ?? null;

    if ((!userId && !extId) || (userId && extId)) {
      throw BadRequestError(
        `Penulis ke-${i + 1}: wajib mengisi salah satu antara 'user_id' (internal) atau 'ext_id' (eksternal).`
      );
    }

    if (userId) {
      if (seenInternalIds.has(userId)) {
        throw BadRequestError(`Penulis internal '${userId}' tercantum lebih dari satu kali.`);
      }
      seenInternalIds.add(userId);
    }

    if (extId) {
      if (seenExtIds.has(extId)) {
        throw BadRequestError(`Penulis eksternal '${extId}' tercantum lebih dari satu kali.`);
      }
      seenExtIds.add(extId);
    }

    const rawPeran = toOptionalString(item.peran) || defaultPeran;
    const canonicalPeran = ALLOWED_PERAN_MAP[rawPeran.toLowerCase()];
    if (!canonicalPeran) {
      throw BadRequestError(
        `Penulis ke-${i + 1}: 'peran' harus salah satu dari Penulis, Editor, Penerjemah, atau Penemu/Inventor.`
      );
    }

    const urutan = toOptionalInt(item.urutan, `penulis[${i}].urutan`) ?? i + 1;

    normalized.push({
      user_id: userId,
      ext_id: extId,
      urutan: Math.max(1, urutan),
      afiliasi: toOptionalString(item.afiliasi) ?? null,
      peran: canonicalPeran,
      correspond: toBoolean(item.correspond, false),
    });
  }

  const correspondCount = normalized.filter((p) => p.correspond).length;
  if (correspondCount > 1) {
    throw BadRequestError(
      'Maksimal hanya boleh terdapat 1 Corresponding Author (correspond = true).'
    );
  }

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
    for (const writer of normalized) {
      if (!writer.user_id) continue;
      const writerRole = userMap.get(writer.user_id);
      if (!writerRole) {
        throw BadRequestError(
          `Penulis internal dengan user_id '${writer.user_id}' tidak ditemukan atau tidak aktif.`
        );
      }
      if (writerRole !== Role.Dosen && writerRole !== Role.Mahasiswa) {
        throw BadRequestError(
          `Akun dengan role '${writerRole}' tidak dapat dijadikan penulis internal (hanya Dosen atau Mahasiswa).`
        );
      }
    }
  }

  if (seenExtIds.size > 0) {
    const extCount = await prisma.kolaboratorExternal.count({
      where: { ext_id: { in: Array.from(seenExtIds) } },
    });
    if (extCount !== seenExtIds.size) {
      throw BadRequestError('Salah satu ext_id kolaborator eksternal tidak ditemukan.');
    }
  }

  return normalized;
}

export const publikasiInclude = {
  creator: {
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
  kategori: true,
  kategori_capaian: true,
  penelitian: {
    select: {
      penelitian_id: true,
      judul_kegiatan: true,
      tahun_pelaksanaan: true,
    },
  },
  penulis: {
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
    orderBy: { urutan: 'asc' as const },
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
} satisfies Prisma.PublikasiKaryaInclude;
