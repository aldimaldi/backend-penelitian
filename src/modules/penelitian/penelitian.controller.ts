import { Request, Response } from 'express';
import { prisma, Prisma, Role } from '../../config/prisma';
import { AuthUser } from '../../middlewares/auth.middleware';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import {
  deleteStoredFile,
  extractMulterFiles,
  resolveDokumenList,
  toStoredPublicPath,
} from '../../utils/file.helper';
import {
  getPagination,
  toDecimalNumber,
  toOptionalDate,
  toOptionalInt,
  toOptionalString,
  toRequiredInt,
} from '../../utils/parse.helper';
import { withdrawPointsTx } from '../../utils/points.helper';
import { sendSuccess } from '../../utils/response';
import {
  parseAndValidateAnggotaPenelitian,
  penelitianInclude,
} from './penelitian.helper';

function computePenelitianOwnership(
  item: {
    user_id: string;
    status: number;
    anggota: Array<{ user_id: string | null; peran: string }>;
  },
  user: AuthUser
): { is_owner: boolean; can_edit: boolean } {
  // Mahasiswa pada modul Penelitian SELALU read-only (`is_owner = false`)
  if (user.role === Role.Mahasiswa) {
    return { is_owner: false, can_edit: false };
  }
  if (user.role === Role.Admin) {
    return { is_owner: true, can_edit: true };
  }
  if (user.role === Role.Dosen) {
    const isCreator = item.user_id === user.user_id;
    const isKetua = item.anggota.some(
      (a) => a.user_id === user.user_id && a.peran.trim().toLowerCase() === 'ketua'
    );
    const owner = isCreator || isKetua;
    return {
      is_owner: owner,
      can_edit: owner && item.status !== 1,
    };
  }
  return { is_owner: false, can_edit: false };
}

function canViewPenelitian(
  item: {
    user_id: string;
    anggota: Array<{ user_id: string | null }>;
  },
  user: AuthUser
): boolean {
  if (
    user.role === Role.Admin ||
    user.role === Role.LPPM ||
    user.role === Role.Reviewer
  ) {
    return true;
  }

  if (user.role === Role.Mahasiswa) {
    return item.anggota.some((a) => a.user_id === user.user_id);
  }

  if (user.role === Role.Dosen) {
    return (
      item.user_id === user.user_id ||
      item.anggota.some((a) => a.user_id === user.user_id)
    );
  }

  return false;
}

/**
 * GET /api/penelitian/getDataPenelitian
 */
export async function getDataPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>);
  const search = toOptionalString(req.query.search);
  const statusFilter = toOptionalInt(req.query.status, 'status');

  const accessWhere: Prisma.PenelitianWhereInput =
    user.role === Role.Mahasiswa
      ? { anggota: { some: { user_id: user.user_id } } }
      : user.role === Role.Dosen
      ? {
          OR: [
            { user_id: user.user_id },
            { anggota: { some: { user_id: user.user_id } } },
          ],
        }
      : {};

  const where: Prisma.PenelitianWhereInput = {
    is_deleted: false,
    ...accessWhere,
    ...(statusFilter !== undefined && statusFilter !== null ? { status: statusFilter } : {}),
    ...(search
      ? {
          AND: [
            {
              OR: [
                { judul_kegiatan: { contains: search, mode: 'insensitive' } },
                { lokasi_kegiatan: { contains: search, mode: 'insensitive' } },
                { no_sk_penugasan: { contains: search, mode: 'insensitive' } },
              ],
            },
          ],
        }
      : {}),
  };

  const [total, list] = await Promise.all([
    prisma.penelitian.count({ where }),
    prisma.penelitian.findMany({
      where,
      include: penelitianInclude,
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  const enriched = list.map((item) => ({
    ...item,
    ...computePenelitianOwnership(item, user),
  }));

  return sendSuccess(res, 'Berhasil mengambil daftar penelitian.', enriched, 200, {
    page,
    limit,
    total,
    total_pages: Math.ceil(total / limit),
  });
}

/**
 * GET /api/penelitian/opsiPenelitian
 * Opsi dropdown aktivitas litabmas (untuk mengaitkan Publikasi Karya / HKI ke Penelitian).
 */
export async function opsiPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;

  const where: Prisma.PenelitianWhereInput = {
    is_deleted: false,
    ...(user.role === Role.Mahasiswa
      ? { anggota: { some: { user_id: user.user_id } } }
      : user.role === Role.Dosen
      ? {
          OR: [
            { user_id: user.user_id },
            { anggota: { some: { user_id: user.user_id } } },
          ],
        }
      : {}),
  };

  const options = await prisma.penelitian.findMany({
    where,
    select: {
      penelitian_id: true,
      judul_kegiatan: true,
      lokasi_kegiatan: true,
      tahun_usulan: true,
      tahun_pelaksanaan: true,
      status: true,
    },
    orderBy: { tahun_pelaksanaan: 'desc' },
  });

  return sendSuccess(res, 'Berhasil mengambil opsi penelitian (Litabmas).', options);
}

/**
 * GET /api/penelitian/detailPenelitian/:penelitianId
 */
export async function detailPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { penelitianId } = req.params;

  const item = await prisma.penelitian.findFirst({
    where: { penelitian_id: penelitianId, is_deleted: false },
    include: penelitianInclude,
  });

  if (!item) {
    throw NotFoundError('Data penelitian tidak ditemukan.');
  }

  if (!canViewPenelitian(item, user)) {
    throw ForbiddenError('Anda tidak memiliki hak akses untuk melihat detail penelitian ini.');
  }

  return sendSuccess(res, 'Berhasil mengambil detail penelitian.', {
    ...item,
    ...computePenelitianOwnership(item, user),
  });
}

/**
 * POST /api/penelitian/addPenelitian
 * Hanya Dosen & Admin (Mahasiswa ditolak 403 di middleware).
 */
export async function addPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const judulKegiatan = toOptionalString(body.judul_kegiatan);
  if (!judulKegiatan) {
    throw BadRequestError("Field 'judul_kegiatan' wajib diisi.");
  }

  const lokasiKegiatan = toOptionalString(body.lokasi_kegiatan);
  if (!lokasiKegiatan) {
    throw BadRequestError("Field 'lokasi_kegiatan' wajib diisi.");
  }

  const lamaKegiatan = toOptionalString(body.lama_kegiatan);
  if (!lamaKegiatan) {
    throw BadRequestError("Field 'lama_kegiatan' wajib diisi.");
  }

  const tahunUsulan = toRequiredInt(body.tahun_usulan, 'tahun_usulan');
  const tahunKegiatan = toRequiredInt(body.tahun_kegiatan ?? tahunUsulan, 'tahun_kegiatan');
  const tahunPelaksanaan = toRequiredInt(
    body.tahun_pelaksanaan ?? tahunKegiatan,
    'tahun_pelaksanaan'
  );
  const tahunPelaksanaanKe =
    toOptionalInt(body.tahun_pelaksanaan_ke, 'tahun_pelaksanaan_ke') ?? 1;

  const kelompokBidangId = toOptionalInt(body.kelompok_bidang_id, 'kelompok_bidang_id') ?? null;
  const skimId = toOptionalInt(body.skim_id, 'skim_id') ?? null;
  const point = toOptionalInt(body.point, 'point') ?? 500;
  if (point < 0) {
    throw BadRequestError("Field 'point' tidak boleh bernilai negatif.");
  }

  const danaDikti = toDecimalNumber(body.dana_dikti, 'dana_dikti', 0);
  const danaPt = toDecimalNumber(body.dana_perguruan_tinggi, 'dana_perguruan_tinggi', 0);
  const danaLain = toDecimalNumber(body.dana_institusi_lain, 'dana_institusi_lain', 0);
  const noSk = toOptionalString(body.no_sk_penugasan) ?? null;
  const tglSk = toOptionalDate(body.tgl_sk_penugasan, 'tgl_sk_penugasan') ?? null;

  const anggotaList = await parseAndValidateAnggotaPenelitian(body.anggota, user, true);
  const dokumenList = resolveDokumenList(body, files, 'dokumen-penelitian', { isCreate: true })!;

  const created = await prisma.$transaction(async (tx) => {
    const penelitian = await tx.penelitian.create({
      data: {
        user_id: user.user_id,
        kelompok_bidang_id: kelompokBidangId,
        skim_id: skimId,
        judul_kegiatan: judulKegiatan,
        lokasi_kegiatan: lokasiKegiatan,
        tahun_usulan: tahunUsulan,
        tahun_kegiatan: tahunKegiatan,
        tahun_pelaksanaan: tahunPelaksanaan,
        tahun_pelaksanaan_ke: tahunPelaksanaanKe,
        lama_kegiatan: lamaKegiatan,
        dana_dikti: danaDikti,
        dana_perguruan_tinggi: danaPt,
        dana_institusi_lain: danaLain,
        no_sk_penugasan: noSk,
        tgl_sk_penugasan: tglSk,
        point,
        status: 0,
        anggota: {
          create: anggotaList!.map((a) => ({
            user_id: a.user_id,
            ext_id: a.ext_id,
            peran: a.peran,
            status: a.status,
          })),
        },
        dokumen: {
          create: dokumenList.map((d) => ({
            jenis_dokumen_id: d.jenis_dokumen_id,
            nama_dok: d.nama_dok,
            keterangan: d.keterangan,
            tautan_dok: d.tautan_dok,
            file: d.uploadedFilePath,
          })),
        },
      },
      include: penelitianInclude,
    });

    return penelitian;
  });

  return sendSuccess(
    res,
    'Berhasil menambahkan data penelitian beserta dokumen pendukung.',
    {
      ...created,
      ...computePenelitianOwnership(created, user),
    },
    201
  );
}

/**
 * PUT & PATCH /api/penelitian/editPenelitian/:penelitianId
 */
export async function editPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { penelitianId } = req.params;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const existing = await prisma.penelitian.findFirst({
    where: { penelitian_id: penelitianId, is_deleted: false },
    include: { anggota: true, dokumen: true },
  });

  if (!existing) {
    throw NotFoundError('Data penelitian tidak ditemukan.');
  }

  const { is_owner } = computePenelitianOwnership(existing, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Ketua Penelitian yang memiliki akses untuk mengubah data penelitian ini.'
    );
  }

  if (existing.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError(
      'Data penelitian yang sudah disetujui (Approved) tidak dapat diubah kembali.'
    );
  }

  const anggotaList = await parseAndValidateAnggotaPenelitian(body.anggota, user, false);
  const incomingDokumen = resolveDokumenList(body, files, 'dokumen-penelitian', {
    isCreate: false,
  });

  const oldFilesToDelete: string[] = [];

  if (incomingDokumen) {
    const existingDocMap = new Map(existing.dokumen.map((d) => [d.dokumen_id, d]));
    const retainedIds = new Set<string>();

    for (let i = 0; i < incomingDokumen.length; i++) {
      const doc = incomingDokumen[i];
      if (doc.dokumen_id) {
        const prev = existingDocMap.get(doc.dokumen_id);
        if (!prev) {
          throw BadRequestError(
            `Dokumen dengan dokumen_id '${doc.dokumen_id}' tidak ditemukan pada penelitian ini.`
          );
        }
        retainedIds.add(doc.dokumen_id);
        const effectiveFile = doc.uploadedFilePath ?? prev.file;
        const effectiveLink = doc.tautan_dok !== null ? doc.tautan_dok : prev.tautan_dok;
        if (!effectiveFile && !effectiveLink) {
          throw BadRequestError(
            `Dokumen '${doc.nama_dok}' wajib memiliki minimal salah satu antara file atau tautan_dok.`
          );
        }
        if (doc.uploadedFilePath && prev.file && prev.file !== doc.uploadedFilePath) {
          oldFilesToDelete.push(prev.file);
        }
      }
    }

    for (const prevDoc of existing.dokumen) {
      if (!retainedIds.has(prevDoc.dokumen_id) && prevDoc.file) {
        oldFilesToDelete.push(prevDoc.file);
      }
    }
  }

  // Jika data sebelumnya berstatus 2 (Ditolak), kembalikan ke 0 (Proses)
  const nextStatus = existing.status === 2 ? 0 : existing.status;

  const updated = await prisma.$transaction(async (tx) => {
    if (anggotaList) {
      await tx.anggotaPenelitian.deleteMany({ where: { penelitian_id: penelitianId } });
      await tx.anggotaPenelitian.createMany({
        data: anggotaList.map((a) => ({
          penelitian_id: penelitianId,
          user_id: a.user_id,
          ext_id: a.ext_id,
          peran: a.peran,
          status: a.status,
        })),
      });
    }

    if (incomingDokumen) {
      const existingDocMap = new Map(existing.dokumen.map((d) => [d.dokumen_id, d]));
      const keepIds = incomingDokumen
        .map((d) => d.dokumen_id)
        .filter((id): id is string => Boolean(id));

      await tx.dokumenPenelitian.deleteMany({
        where: {
          penelitian_id: penelitianId,
          ...(keepIds.length > 0 ? { dokumen_id: { notIn: keepIds } } : {}),
        },
      });

      for (const doc of incomingDokumen) {
        if (doc.dokumen_id) {
          const prev = existingDocMap.get(doc.dokumen_id)!;
          await tx.dokumenPenelitian.update({
            where: { dokumen_id: doc.dokumen_id },
            data: {
              nama_dok: doc.nama_dok,
              jenis_dokumen_id: doc.jenis_dokumen_id,
              keterangan: doc.keterangan,
              tautan_dok: doc.tautan_dok !== null ? doc.tautan_dok : prev.tautan_dok,
              file: doc.uploadedFilePath ?? prev.file,
            },
          });
        } else {
          await tx.dokumenPenelitian.create({
            data: {
              penelitian_id: penelitianId,
              nama_dok: doc.nama_dok,
              jenis_dokumen_id: doc.jenis_dokumen_id,
              keterangan: doc.keterangan,
              tautan_dok: doc.tautan_dok,
              file: doc.uploadedFilePath,
            },
          });
        }
      }
    }

    return tx.penelitian.update({
      where: { penelitian_id: penelitianId },
      data: {
        ...(body.kelompok_bidang_id !== undefined
          ? { kelompok_bidang_id: toOptionalInt(body.kelompok_bidang_id, 'kelompok_bidang_id') }
          : {}),
        ...(body.skim_id !== undefined
          ? { skim_id: toOptionalInt(body.skim_id, 'skim_id') }
          : {}),
        ...(body.judul_kegiatan !== undefined
          ? { judul_kegiatan: toOptionalString(body.judul_kegiatan) || existing.judul_kegiatan }
          : {}),
        ...(body.lokasi_kegiatan !== undefined
          ? { lokasi_kegiatan: toOptionalString(body.lokasi_kegiatan) || existing.lokasi_kegiatan }
          : {}),
        ...(body.tahun_usulan !== undefined
          ? { tahun_usulan: toRequiredInt(body.tahun_usulan, 'tahun_usulan') }
          : {}),
        ...(body.tahun_kegiatan !== undefined
          ? { tahun_kegiatan: toRequiredInt(body.tahun_kegiatan, 'tahun_kegiatan') }
          : {}),
        ...(body.tahun_pelaksanaan !== undefined
          ? { tahun_pelaksanaan: toRequiredInt(body.tahun_pelaksanaan, 'tahun_pelaksanaan') }
          : {}),
        ...(body.tahun_pelaksanaan_ke !== undefined
          ? {
              tahun_pelaksanaan_ke: toRequiredInt(
                body.tahun_pelaksanaan_ke,
                'tahun_pelaksanaan_ke'
              ),
            }
          : {}),
        ...(body.lama_kegiatan !== undefined
          ? { lama_kegiatan: toOptionalString(body.lama_kegiatan) || existing.lama_kegiatan }
          : {}),
        ...(body.dana_dikti !== undefined
          ? { dana_dikti: toDecimalNumber(body.dana_dikti, 'dana_dikti') }
          : {}),
        ...(body.dana_perguruan_tinggi !== undefined
          ? {
              dana_perguruan_tinggi: toDecimalNumber(
                body.dana_perguruan_tinggi,
                'dana_perguruan_tinggi'
              ),
            }
          : {}),
        ...(body.dana_institusi_lain !== undefined
          ? {
              dana_institusi_lain: toDecimalNumber(
                body.dana_institusi_lain,
                'dana_institusi_lain'
              ),
            }
          : {}),
        ...(body.no_sk_penugasan !== undefined
          ? { no_sk_penugasan: toOptionalString(body.no_sk_penugasan) ?? null }
          : {}),
        ...(body.tgl_sk_penugasan !== undefined
          ? { tgl_sk_penugasan: toOptionalDate(body.tgl_sk_penugasan, 'tgl_sk_penugasan') }
          : {}),
        ...(body.point !== undefined ? { point: toRequiredInt(body.point, 'point') } : {}),
        status: nextStatus,
      },
      include: penelitianInclude,
    });
  });

  // Hapus file fisik lama setelah transaksi commit
  await Promise.all(oldFilesToDelete.map((filePath) => deleteStoredFile(filePath)));

  return sendSuccess(res, 'Berhasil memperbarui data penelitian.', {
    ...updated,
    ...computePenelitianOwnership(updated, user),
  });
}

/**
 * DELETE /api/penelitian/deletePenelitian/:penelitianId
 */
export async function deletePenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { penelitianId } = req.params;

  const existing = await prisma.penelitian.findFirst({
    where: { penelitian_id: penelitianId, is_deleted: false },
    include: { anggota: true },
  });

  if (!existing) {
    throw NotFoundError('Data penelitian tidak ditemukan.');
  }

  const { is_owner } = computePenelitianOwnership(existing, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Ketua Penelitian yang memiliki akses untuk menghapus penelitian ini.'
    );
  }

  if (existing.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError(
      'Data penelitian yang sudah disetujui (Approved) tidak dapat dihapus oleh pengusul.'
    );
  }

  await prisma.$transaction(async (tx) => {
    // Apabila data berstatus 1 (Approved) dihapus (misal oleh Admin), tarik poin kembali secara atomik
    if (existing.status === 1 && existing.point > 0) {
      const internalIds = [
        existing.user_id,
        ...existing.anggota.map((a) => a.user_id),
      ];
      await withdrawPointsTx(tx, internalIds, existing.point);
    }

    await tx.penelitian.update({
      where: { penelitian_id: penelitianId },
      data: {
        is_deleted: true,
        deleted_at: new Date(),
      },
    });
  });

  return sendSuccess(res, 'Data penelitian berhasil dihapus.', {
    penelitian_id: penelitianId,
  });
}

// ============================================================================
// CRUD DOKUMEN PENELITIAN
// ============================================================================

export async function addDokumenPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const penelitianId = toOptionalString(body.penelitian_id);
  if (!penelitianId) {
    throw BadRequestError("Field 'penelitian_id' wajib diisi.");
  }

  const penelitian = await prisma.penelitian.findFirst({
    where: { penelitian_id: penelitianId, is_deleted: false },
    include: { anggota: true },
  });

  if (!penelitian) {
    throw NotFoundError('Data penelitian tidak ditemukan.');
  }

  const { is_owner } = computePenelitianOwnership(penelitian, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Ketua Penelitian yang dapat menambah dokumen penelitian.'
    );
  }

  if (penelitian.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Penelitian yang sudah disetujui tidak dapat ditambah dokumen.');
  }

  const namaDok = toOptionalString(body.nama_dok);
  if (!namaDok) {
    throw BadRequestError("Field 'nama_dok' wajib diisi.");
  }

  const uploadedFile = files[0];
  const filePath = uploadedFile
    ? toStoredPublicPath('dokumen-penelitian', uploadedFile.filename)
    : null;
  const tautanDok = toOptionalString(body.tautan_dok) ?? null;

  if (!filePath && !tautanDok) {
    throw BadRequestError(
      "Wajib melampirkan minimal salah satu antara berkas 'file' atau 'tautan_dok'."
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    if (penelitian.status === 2) {
      await tx.penelitian.update({
        where: { penelitian_id: penelitianId },
        data: { status: 0 },
      });
    }

    return tx.dokumenPenelitian.create({
      data: {
        penelitian_id: penelitianId,
        jenis_dokumen_id: toOptionalInt(body.jenis_dokumen_id, 'jenis_dokumen_id') ?? null,
        nama_dok: namaDok,
        keterangan: toOptionalString(body.keterangan ?? body.keterangan_dok) ?? null,
        tautan_dok: tautanDok,
        file: filePath,
      },
      include: { jenis_dokumen: true },
    });
  });

  return sendSuccess(res, 'Berhasil menambahkan dokumen penelitian.', created, 201);
}

export async function detailDokumenPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;

  const doc = await prisma.dokumenPenelitian.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      jenis_dokumen: true,
      penelitian: {
        include: { anggota: true },
      },
    },
  });

  if (!doc || doc.penelitian.is_deleted) {
    throw NotFoundError('Dokumen penelitian tidak ditemukan.');
  }

  if (!canViewPenelitian(doc.penelitian, user)) {
    throw ForbiddenError('Anda tidak memiliki hak akses untuk melihat dokumen ini.');
  }

  const { penelitian: _p, ...docData } = doc;
  return sendSuccess(res, 'Berhasil mengambil detail dokumen penelitian.', docData);
}

export async function editDokumenPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const doc = await prisma.dokumenPenelitian.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      penelitian: {
        include: { anggota: true },
      },
    },
  });

  if (!doc || doc.penelitian.is_deleted) {
    throw NotFoundError('Dokumen penelitian tidak ditemukan.');
  }

  const { is_owner } = computePenelitianOwnership(doc.penelitian, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Ketua Penelitian yang dapat mengubah dokumen penelitian.'
    );
  }

  if (doc.penelitian.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Dokumen pada penelitian yang sudah disetujui tidak dapat diubah.');
  }

  const uploadedFile = files[0];
  const nextFile = uploadedFile
    ? toStoredPublicPath('dokumen-penelitian', uploadedFile.filename)
    : doc.file;
  const nextTautan =
    body.tautan_dok !== undefined ? toOptionalString(body.tautan_dok) ?? null : doc.tautan_dok;

  if (!nextFile && !nextTautan) {
    throw BadRequestError(
      "Dokumen wajib memiliki minimal salah satu antara 'file' atau 'tautan_dok'."
    );
  }

  const oldFileToDelete = uploadedFile && doc.file ? doc.file : null;

  const updated = await prisma.$transaction(async (tx) => {
    if (doc.penelitian.status === 2) {
      await tx.penelitian.update({
        where: { penelitian_id: doc.penelitian_id },
        data: { status: 0 },
      });
    }

    return tx.dokumenPenelitian.update({
      where: { dokumen_id: dokumenId },
      data: {
        ...(body.nama_dok !== undefined
          ? { nama_dok: toOptionalString(body.nama_dok) || doc.nama_dok }
          : {}),
        ...(body.jenis_dokumen_id !== undefined
          ? { jenis_dokumen_id: toOptionalInt(body.jenis_dokumen_id, 'jenis_dokumen_id') }
          : {}),
        ...(body.keterangan !== undefined || body.keterangan_dok !== undefined
          ? { keterangan: toOptionalString(body.keterangan ?? body.keterangan_dok) ?? null }
          : {}),
        tautan_dok: nextTautan,
        file: nextFile,
      },
      include: { jenis_dokumen: true },
    });
  });

  if (oldFileToDelete) {
    await deleteStoredFile(oldFileToDelete);
  }

  return sendSuccess(res, 'Berhasil memperbarui dokumen penelitian.', updated);
}

export async function deleteDokumenPenelitian(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;

  const doc = await prisma.dokumenPenelitian.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      penelitian: {
        include: { anggota: true },
      },
    },
  });

  if (!doc || doc.penelitian.is_deleted) {
    throw NotFoundError('Dokumen penelitian tidak ditemukan.');
  }

  const { is_owner } = computePenelitianOwnership(doc.penelitian, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Ketua Penelitian yang dapat menghapus dokumen penelitian.'
    );
  }

  if (doc.penelitian.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Dokumen pada penelitian yang sudah disetujui tidak dapat dihapus.');
  }

  const docCount = await prisma.dokumenPenelitian.count({
    where: { penelitian_id: doc.penelitian_id },
  });
  if (docCount <= 1) {
    throw BadRequestError('Minimal wajib terdapat 1 dokumen pada setiap penelitian.');
  }

  await prisma.dokumenPenelitian.delete({ where: { dokumen_id: dokumenId } });
  if (doc.file) {
    await deleteStoredFile(doc.file);
  }

  return sendSuccess(res, 'Dokumen penelitian berhasil dihapus.', { dokumen_id: dokumenId });
}
