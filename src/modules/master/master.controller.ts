import { Request, Response } from 'express';
import { ModulCapaian, prisma, Prisma } from '../../config/prisma';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import {
  toBoolean,
  toOptionalString,
  toOptionalUuid,
  toRequiredInt,
} from '../../utils/parse.helper';
import { sendSuccess } from '../../utils/response';
import {
  fakultasSchema,
  jenisDokumenSchema,
  kategoriCapaianSchema,
  kategoriHkiSchema,
  kategoriPublikasiSchema,
  kelompokBidangSchema,
  kolaboratorExternalSchema,
  prodiSchema,
  skimKegiatanSchema,
} from './master.validation';

// ============================================================================
// 0. MASTER FAKULTAS & PROGRAM STUDI (DINAMIS)
// ============================================================================
export async function getFakultas(req: Request, res: Response): Promise<Response> {
  const search = toOptionalString(req.query.search);
  const data = await prisma.fakultas.findMany({
    where: search
      ? {
          OR: [
            { kode_fakultas: { contains: search, mode: 'insensitive' } },
            { nama_fakultas: { contains: search, mode: 'insensitive' } },
          ],
        }
      : undefined,
    include: {
      prodi: {
        orderBy: { nama_prodi: 'asc' },
      },
    },
    orderBy: { nama_fakultas: 'asc' },
  });
  return sendSuccess(res, 'Berhasil mengambil daftar fakultas beserta program studi.', data);
}

export async function createFakultas(req: Request, res: Response): Promise<Response> {
  const input = fakultasSchema.parse(req.body);
  const created = await prisma.fakultas.create({
    data: input,
    include: { prodi: true },
  });
  return sendSuccess(res, 'Berhasil menambahkan master fakultas.', created, 201);
}

export async function updateFakultas(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const input = fakultasSchema.partial().parse(req.body);
  const existing = await prisma.fakultas.findUnique({ where: { fakultas_id: id } });
  if (!existing) throw NotFoundError('Fakultas tidak ditemukan.');

  const updated = await prisma.fakultas.update({
    where: { fakultas_id: id },
    data: input,
    include: { prodi: true },
  });
  return sendSuccess(res, 'Berhasil memperbarui master fakultas.', updated);
}

export async function deleteFakultas(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const existing = await prisma.fakultas.findUnique({ where: { fakultas_id: id } });
  if (!existing) throw NotFoundError('Fakultas tidak ditemukan.');

  const prodiCount = await prisma.prodi.count({ where: { fakultas_id: id } });
  if (prodiCount > 0) {
    throw BadRequestError(
      'Fakultas tidak dapat dihapus karena masih memiliki Program Studi terdaftar.'
    );
  }

  await prisma.fakultas.delete({ where: { fakultas_id: id } });
  return sendSuccess(res, 'Berhasil menghapus master fakultas.', { fakultas_id: id });
}

export async function getProdi(req: Request, res: Response): Promise<Response> {
  const fakultasId = toOptionalUuid(req.query.fakultas_id, 'fakultas_id');
  const search = toOptionalString(req.query.search);

  const where: Prisma.ProdiWhereInput = {
    ...(fakultasId ? { fakultas_id: fakultasId } : {}),
    ...(search
      ? {
          OR: [
            { kode_prodi: { contains: search, mode: 'insensitive' } },
            { nama_prodi: { contains: search, mode: 'insensitive' } },
            { fakultas: { nama_fakultas: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const data = await prisma.prodi.findMany({
    where,
    include: { fakultas: true },
    orderBy: [{ fakultas: { nama_fakultas: 'asc' } }, { nama_prodi: 'asc' }],
  });
  return sendSuccess(res, 'Berhasil mengambil daftar program studi.', data);
}

export async function createProdi(req: Request, res: Response): Promise<Response> {
  const input = prodiSchema.parse(req.body);
  const fak = await prisma.fakultas.findUnique({ where: { fakultas_id: input.fakultas_id } });
  if (!fak) {
    throw NotFoundError('Fakultas referensi (fakultas_id) tidak ditemukan.');
  }

  const created = await prisma.prodi.create({
    data: {
      fakultas_id: input.fakultas_id,
      kode_prodi: input.kode_prodi,
      nama_prodi: input.nama_prodi,
      jenjang: toOptionalString(input.jenjang) ?? null,
    },
    include: { fakultas: true },
  });
  return sendSuccess(res, 'Berhasil menambahkan master program studi.', created, 201);
}

export async function updateProdi(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const input = prodiSchema.partial().parse(req.body);
  const existing = await prisma.prodi.findUnique({ where: { prodi_id: id } });
  if (!existing) throw NotFoundError('Program studi tidak ditemukan.');

  if (input.fakultas_id) {
    const fak = await prisma.fakultas.findUnique({ where: { fakultas_id: input.fakultas_id } });
    if (!fak) throw NotFoundError('Fakultas referensi (fakultas_id) tidak ditemukan.');
  }

  const updated = await prisma.prodi.update({
    where: { prodi_id: id },
    data: {
      ...(input.fakultas_id !== undefined ? { fakultas_id: input.fakultas_id } : {}),
      ...(input.kode_prodi !== undefined ? { kode_prodi: input.kode_prodi } : {}),
      ...(input.nama_prodi !== undefined ? { nama_prodi: input.nama_prodi } : {}),
      ...(input.jenjang !== undefined ? { jenjang: toOptionalString(input.jenjang) ?? null } : {}),
    },
    include: { fakultas: true },
  });
  return sendSuccess(res, 'Berhasil memperbarui master program studi.', updated);
}

export async function deleteProdi(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const existing = await prisma.prodi.findUnique({ where: { prodi_id: id } });
  if (!existing) throw NotFoundError('Program studi tidak ditemukan.');

  const usedCount = await prisma.userProfile.count({
    where: { prodi_id: id, user: { deleted_at: null } },
  });
  if (usedCount > 0) {
    throw BadRequestError(
      'Program studi tidak dapat dihapus karena sedang digunakan oleh profil pengguna aktif.'
    );
  }

  await prisma.prodi.delete({ where: { prodi_id: id } });
  return sendSuccess(res, 'Berhasil menghapus master program studi.', { prodi_id: id });
}

// ============================================================================
// 1. MASTER KATEGORI CAPAIAN (UNTUK PUBLIKASI KARYA & HKI)
// ============================================================================
export async function getKategoriCapaian(req: Request, res: Response): Promise<Response> {
  const modulParam = toOptionalString(req.query.modul)?.toUpperCase();
  const includeInactive = toBoolean(req.query.include_inactive, false);
  const search = toOptionalString(req.query.search);

  let modulFilter: Prisma.KategoriCapaianWhereInput = {};
  if (modulParam) {
    if (modulParam === 'PUBLIKASI') {
      modulFilter = { modul: { in: [ModulCapaian.PUBLIKASI, ModulCapaian.SEMUA] } };
    } else if (modulParam === 'HKI') {
      modulFilter = { modul: { in: [ModulCapaian.HKI, ModulCapaian.SEMUA] } };
    } else if (modulParam === 'SEMUA') {
      modulFilter = {};
    } else {
      throw BadRequestError("Filter 'modul' hanya boleh bernilai 'PUBLIKASI', 'HKI', atau 'SEMUA'.");
    }
  }

  const data = await prisma.kategoriCapaian.findMany({
    where: {
      ...modulFilter,
      ...(includeInactive ? {} : { is_active: true }),
      ...(search
        ? {
            OR: [
              { kode: { contains: search, mode: 'insensitive' } },
              { nama_capaian: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    orderBy: [{ modul: 'asc' }, { nama_capaian: 'asc' }],
  });

  return sendSuccess(res, 'Berhasil mengambil daftar master kategori capaian.', data);
}

export async function createKategoriCapaian(req: Request, res: Response): Promise<Response> {
  const input = kategoriCapaianSchema.parse(req.body);
  const created = await prisma.kategoriCapaian.create({
    data: {
      kode: input.kode,
      nama_capaian: input.nama_capaian,
      modul: input.modul,
      keterangan: toOptionalString(input.keterangan) ?? null,
      is_active: input.is_active ?? true,
    },
  });
  return sendSuccess(res, 'Berhasil menambahkan master kategori capaian.', created, 201);
}

export async function updateKategoriCapaian(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const input = kategoriCapaianSchema.partial().parse(req.body);
  const existing = await prisma.kategoriCapaian.findUnique({ where: { capaian_id: id } });
  if (!existing) throw NotFoundError('Kategori capaian tidak ditemukan.');

  const updated = await prisma.kategoriCapaian.update({
    where: { capaian_id: id },
    data: {
      ...(input.kode !== undefined ? { kode: input.kode } : {}),
      ...(input.nama_capaian !== undefined ? { nama_capaian: input.nama_capaian } : {}),
      ...(input.modul !== undefined ? { modul: input.modul } : {}),
      ...(input.keterangan !== undefined
        ? { keterangan: toOptionalString(input.keterangan) ?? null }
        : {}),
      ...(input.is_active !== undefined ? { is_active: input.is_active } : {}),
    },
  });
  return sendSuccess(res, 'Berhasil memperbarui master kategori capaian.', updated);
}

export async function deleteKategoriCapaian(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const existing = await prisma.kategoriCapaian.findUnique({ where: { capaian_id: id } });
  if (!existing) throw NotFoundError('Kategori capaian tidak ditemukan.');

  const [pubUsed, hkiUsed] = await Promise.all([
    prisma.publikasiKarya.count({ where: { kategori_capaian_id: id, is_deleted: false } }),
    prisma.hki.count({ where: { kategori_capaian_id: id, is_deleted: false } }),
  ]);

  if (pubUsed > 0 || hkiUsed > 0) {
    throw BadRequestError(
      'Kategori capaian tidak dapat dihapus karena sedang digunakan pada data Publikasi Karya atau HKI aktif.'
    );
  }

  await prisma.kategoriCapaian.delete({ where: { capaian_id: id } });
  return sendSuccess(res, 'Berhasil menghapus master kategori capaian.', { capaian_id: id });
}

// ============================================================================
// 2. KELOMPOK BIDANG
// ============================================================================
export async function getKelompokBidang(_req: Request, res: Response): Promise<Response> {
  const data = await prisma.kelompokBidang.findMany({ orderBy: { id: 'asc' } });
  return sendSuccess(res, 'Berhasil mengambil data kelompok bidang.', data);
}

export async function createKelompokBidang(req: Request, res: Response): Promise<Response> {
  const input = kelompokBidangSchema.parse(req.body);
  const created = await prisma.kelompokBidang.create({ data: input });
  return sendSuccess(res, 'Berhasil menambahkan kelompok bidang.', created, 201);
}

export async function updateKelompokBidang(req: Request, res: Response): Promise<Response> {
  const id = toRequiredInt(req.params.id, 'id');
  const input = kelompokBidangSchema.partial().parse(req.body);
  const existing = await prisma.kelompokBidang.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Kelompok bidang tidak ditemukan.');

  const updated = await prisma.kelompokBidang.update({ where: { id }, data: input });
  return sendSuccess(res, 'Berhasil memperbarui kelompok bidang.', updated);
}

export async function deleteKelompokBidang(req: Request, res: Response): Promise<Response> {
  const id = toRequiredInt(req.params.id, 'id');
  const existing = await prisma.kelompokBidang.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Kelompok bidang tidak ditemukan.');

  await prisma.kelompokBidang.delete({ where: { id } });
  return sendSuccess(res, 'Berhasil menghapus kelompok bidang.', { id });
}

// ============================================================================
// 3. SKIM KEGIATAN
// ============================================================================
export async function getSkimKegiatan(_req: Request, res: Response): Promise<Response> {
  const data = await prisma.skimKegiatan.findMany({ orderBy: { id: 'asc' } });
  return sendSuccess(res, 'Berhasil mengambil data skim kegiatan.', data);
}

export async function createSkimKegiatan(req: Request, res: Response): Promise<Response> {
  const input = skimKegiatanSchema.parse(req.body);
  const created = await prisma.skimKegiatan.create({ data: input });
  return sendSuccess(res, 'Berhasil menambahkan skim kegiatan.', created, 201);
}

export async function updateSkimKegiatan(req: Request, res: Response): Promise<Response> {
  const id = toRequiredInt(req.params.id, 'id');
  const input = skimKegiatanSchema.partial().parse(req.body);
  const existing = await prisma.skimKegiatan.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Skim kegiatan tidak ditemukan.');

  const updated = await prisma.skimKegiatan.update({ where: { id }, data: input });
  return sendSuccess(res, 'Berhasil memperbarui skim kegiatan.', updated);
}

export async function deleteSkimKegiatan(req: Request, res: Response): Promise<Response> {
  const id = toRequiredInt(req.params.id, 'id');
  const existing = await prisma.skimKegiatan.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Skim kegiatan tidak ditemukan.');

  await prisma.skimKegiatan.delete({ where: { id } });
  return sendSuccess(res, 'Berhasil menghapus skim kegiatan.', { id });
}

// ============================================================================
// 4. JENIS DOKUMEN
// ============================================================================
export async function getJenisDokumen(_req: Request, res: Response): Promise<Response> {
  const data = await prisma.jenisDokumen.findMany({ orderBy: { id: 'asc' } });
  return sendSuccess(res, 'Berhasil mengambil data jenis dokumen.', data);
}

export async function createJenisDokumen(req: Request, res: Response): Promise<Response> {
  const input = jenisDokumenSchema.parse(req.body);
  const created = await prisma.jenisDokumen.create({ data: input });
  return sendSuccess(res, 'Berhasil menambahkan jenis dokumen.', created, 201);
}

export async function updateJenisDokumen(req: Request, res: Response): Promise<Response> {
  const id = toRequiredInt(req.params.id, 'id');
  const input = jenisDokumenSchema.partial().parse(req.body);
  const existing = await prisma.jenisDokumen.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Jenis dokumen tidak ditemukan.');

  const updated = await prisma.jenisDokumen.update({ where: { id }, data: input });
  return sendSuccess(res, 'Berhasil memperbarui jenis dokumen.', updated);
}

export async function deleteJenisDokumen(req: Request, res: Response): Promise<Response> {
  const id = toRequiredInt(req.params.id, 'id');
  const existing = await prisma.jenisDokumen.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Jenis dokumen tidak ditemukan.');

  await prisma.jenisDokumen.delete({ where: { id } });
  return sendSuccess(res, 'Berhasil menghapus jenis dokumen.', { id });
}

// ============================================================================
// 5. KATEGORI PUBLIKASI
// ============================================================================
export async function getKategoriPublikasi(req: Request, res: Response): Promise<Response> {
  const namaKategori = toOptionalString(req.query.nama_kategori ?? req.query.jenis);
  const data = await prisma.kategoriPublikasi.findMany({
    where: namaKategori
      ? { nama_kategori: { equals: namaKategori.toUpperCase(), mode: 'insensitive' } }
      : undefined,
    orderBy: [{ nama_kategori: 'asc' }, { point: 'desc' }],
  });
  return sendSuccess(res, 'Berhasil mengambil daftar kategori publikasi.', data);
}

export async function createKategoriPublikasi(req: Request, res: Response): Promise<Response> {
  const input = kategoriPublikasiSchema.parse(req.body);
  const created = await prisma.kategoriPublikasi.create({ data: input });
  return sendSuccess(res, 'Berhasil menambahkan kategori publikasi.', created, 201);
}

export async function updateKategoriPublikasi(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const input = kategoriPublikasiSchema.partial().parse(req.body);
  const existing = await prisma.kategoriPublikasi.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Kategori publikasi tidak ditemukan.');

  const updated = await prisma.kategoriPublikasi.update({ where: { id }, data: input });
  return sendSuccess(res, 'Berhasil memperbarui kategori publikasi.', updated);
}

export async function deleteKategoriPublikasi(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const existing = await prisma.kategoriPublikasi.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Kategori publikasi tidak ditemukan.');

  const usedCount = await prisma.publikasiKarya.count({
    where: { kategori_id: id, is_deleted: false },
  });
  if (usedCount > 0) {
    throw BadRequestError(
      'Kategori publikasi tidak dapat dihapus karena sedang digunakan pada data publikasi aktif.'
    );
  }

  await prisma.kategoriPublikasi.delete({ where: { id } });
  return sendSuccess(res, 'Berhasil menghapus kategori publikasi.', { id });
}

// ============================================================================
// 6. KATEGORI HKI
// ============================================================================
export async function getKategoriHki(_req: Request, res: Response): Promise<Response> {
  const data = await prisma.kategoriHki.findMany({ orderBy: { point: 'desc' } });
  return sendSuccess(res, 'Berhasil mengambil daftar kategori HKI.', data);
}

export async function createKategoriHki(req: Request, res: Response): Promise<Response> {
  const input = kategoriHkiSchema.parse(req.body);
  const created = await prisma.kategoriHki.create({ data: input });
  return sendSuccess(res, 'Berhasil menambahkan kategori HKI.', created, 201);
}

export async function updateKategoriHki(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const input = kategoriHkiSchema.partial().parse(req.body);
  const existing = await prisma.kategoriHki.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Kategori HKI tidak ditemukan.');

  const updated = await prisma.kategoriHki.update({ where: { id }, data: input });
  return sendSuccess(res, 'Berhasil memperbarui kategori HKI.', updated);
}

export async function deleteKategoriHki(req: Request, res: Response): Promise<Response> {
  const { id } = req.params;
  const existing = await prisma.kategoriHki.findUnique({ where: { id } });
  if (!existing) throw NotFoundError('Kategori HKI tidak ditemukan.');

  const usedCount = await prisma.hki.count({
    where: { kategori_id: id, is_deleted: false },
  });
  if (usedCount > 0) {
    throw BadRequestError(
      'Kategori HKI tidak dapat dihapus karena sedang digunakan pada data HKI aktif.'
    );
  }

  await prisma.kategoriHki.delete({ where: { id } });
  return sendSuccess(res, 'Berhasil menghapus kategori HKI.', { id });
}

// ============================================================================
// 7. KOLABORATOR EKSTERNAL
// ============================================================================
export async function getKolaboratorExternal(req: Request, res: Response): Promise<Response> {
  const search = toOptionalString(req.query.search);
  const data = await prisma.kolaboratorExternal.findMany({
    where: search
      ? {
          OR: [
            { nama: { contains: search, mode: 'insensitive' } },
            { instansi: { contains: search, mode: 'insensitive' } },
            { negara: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : undefined,
    orderBy: { nama: 'asc' },
  });
  return sendSuccess(res, 'Berhasil mengambil daftar kolaborator eksternal.', data);
}

export async function getDetailKolaboratorExternal(req: Request, res: Response): Promise<Response> {
  const { extId } = req.params;
  const item = await prisma.kolaboratorExternal.findUnique({ where: { ext_id: extId } });
  if (!item) throw NotFoundError('Kolaborator eksternal tidak ditemukan.');
  return sendSuccess(res, 'Berhasil mengambil detail kolaborator eksternal.', item);
}

export async function createKolaboratorExternal(req: Request, res: Response): Promise<Response> {
  const input = kolaboratorExternalSchema.parse(req.body);
  const created = await prisma.kolaboratorExternal.create({
    data: {
      nama: input.nama,
      negara: input.negara,
      instansi: toOptionalString(input.instansi) ?? null,
      jenkel: input.jenkel ?? null,
      nik: toOptionalString(input.nik) ?? null,
      email: toOptionalString(input.email) ?? null,
      no_hp: toOptionalString(input.no_hp) ?? null,
      alamat: toOptionalString(input.alamat) ?? null,
    },
  });
  return sendSuccess(res, 'Berhasil menambahkan kolaborator eksternal.', created, 201);
}

export async function updateKolaboratorExternal(req: Request, res: Response): Promise<Response> {
  const { extId } = req.params;
  const input = kolaboratorExternalSchema.partial().parse(req.body);
  const existing = await prisma.kolaboratorExternal.findUnique({ where: { ext_id: extId } });
  if (!existing) throw NotFoundError('Kolaborator eksternal tidak ditemukan.');

  const updated = await prisma.kolaboratorExternal.update({
    where: { ext_id: extId },
    data: input,
  });
  return sendSuccess(res, 'Berhasil memperbarui kolaborator eksternal.', updated);
}

export async function deleteKolaboratorExternal(req: Request, res: Response): Promise<Response> {
  const { extId } = req.params;
  const existing = await prisma.kolaboratorExternal.findUnique({ where: { ext_id: extId } });
  if (!existing) throw NotFoundError('Kolaborator eksternal tidak ditemukan.');

  await prisma.kolaboratorExternal.delete({ where: { ext_id: extId } });
  return sendSuccess(res, 'Berhasil menghapus kolaborator eksternal.', { ext_id: extId });
}
