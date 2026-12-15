import { prisma, Prisma } from '../../config/prisma';
import { BadRequestError, NotFoundError } from '../../utils/errors';

/**
 * 13 Opsi Resmi `jenis_hki` SISTER Kemdikbudristek (/kekayaan_intelektual)
 */
export const SISTER_JENIS_HKI_OPTIONS = [
  'Paten',
  'Paten Sederhana',
  'Paten Internasional',
  'Hak Cipta',
  'Hak Cipta Nasional',
  'Hak Cipta Internasional',
  'Desain Industri',
  'Desain Tata Letak Sirkuit Terpadu',
  'Merek',
  'Rahasia Dagang',
  'Perlindungan Varietas Tanaman',
  'Indikasi Geografis',
  'Teknologi Tepat Guna',
] as const;

const EXTRA_SISTER_ALIASES = [
  'Paten Nasional',
  'Merek Dagang',
  'Desain Industri Internasional',
  'Merek Internasional',
  'Rekayasa Sosial',
  'Karya Seni',
];

export function normalizeAndValidateJenisHki(rawJenis: string): string {
  const cleaned = rawJenis.trim();
  if (!cleaned) {
    throw BadRequestError("Field 'jenis_hki' wajib diisi.");
  }

  const allAllowed = [...SISTER_JENIS_HKI_OPTIONS, ...EXTRA_SISTER_ALIASES];
  const matched = allAllowed.find((opt) => opt.toLowerCase() === cleaned.toLowerCase());
  if (matched) {
    return matched;
  }

  throw BadRequestError(
    `Nilai 'jenis_hki' ('${cleaned}') tidak termasuk dalam 13 opsi standar SISTER: ${SISTER_JENIS_HKI_OPTIONS.join(
      ', '
    )}.`
  );
}

export function mapJenisHkiToNamaKategori(
  jenisHki: string
): 'INTERNASIONAL' | 'NASIONAL' | 'LOKAL' {
  const lower = jenisHki.toLowerCase();
  if (lower.includes('internasional')) {
    return 'INTERNASIONAL';
  }
  if (lower.includes('nasional') || lower.includes('paten')) {
    return 'NASIONAL';
  }
  return 'LOKAL';
}

export async function resolveKategoriHkiId(
  explicitKategoriId: string | null | undefined,
  jenisHki: string
): Promise<string> {
  if (explicitKategoriId) {
    const found = await prisma.kategoriHki.findUnique({ where: { id: explicitKategoriId } });
    if (!found) {
      throw NotFoundError('Kategori HKI tidak ditemukan.');
    }
    return found.id;
  }

  const targetNamaKategori = mapJenisHkiToNamaKategori(jenisHki);
  const autoKategori = await prisma.kategoriHki.findFirst({
    where: {
      nama_kategori: { equals: targetNamaKategori, mode: 'insensitive' },
    },
  });

  if (!autoKategori) {
    throw NotFoundError(
      `Master kategori_hki '${targetNamaKategori}' Tidak Ditemukan !.`
    );
  }

  return autoKategori.id;
}

export const hkiInclude = {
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
} satisfies Prisma.HkiInclude;
