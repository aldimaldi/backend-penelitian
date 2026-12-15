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
  toOptionalDate,
  toOptionalInt,
  toOptionalString,
} from '../../utils/parse.helper';
import { withdrawPointsTx } from '../../utils/points.helper';
import { sendSuccess } from '../../utils/response';
import {
  parseAndValidatePenulis,
  resolveKategoriCapaianId,
} from '../publikasi-karya/publikasi.helper';
import {
  hkiInclude,
  mapJenisHkiToNamaKategori,
  normalizeAndValidateJenisHki,
  resolveKategoriHkiId,
  SISTER_JENIS_HKI_OPTIONS,
} from './hki.helper';

function computeHkiOwnership(
  item: {
    user_id: string;
    status: number;
    penulis: Array<{ user_id: string | null; correspond: boolean }>;
  },
  user: AuthUser
): { is_owner: boolean; can_edit: boolean } {
  if (user.role === Role.Admin) {
    return { is_owner: true, can_edit: true };
  }

  if (user.role === Role.Dosen || user.role === Role.Mahasiswa) {
    const isCreator = item.user_id === user.user_id;
    const isCorrespond = item.penulis.some(
      (p) => p.user_id === user.user_id && p.correspond === true
    );
    const owner = isCreator || isCorrespond;
    return {
      is_owner: owner,
      can_edit: owner && item.status !== 1,
    };
  }

  return { is_owner: false, can_edit: false };
}

function canViewHki(
  item: {
    user_id: string;
    penulis: Array<{ user_id: string | null }>;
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

  if (user.role === Role.Dosen || user.role === Role.Mahasiswa) {
    return (
      item.user_id === user.user_id ||
      item.penulis.some((p) => p.user_id === user.user_id)
    );
  }

  return false;
}

/**
 * GET /api/hki/opsiJenisHki
 * Daftar 13 jenis_hki standar SISTER beserta pemetaan kategori otomatisnya.
 */
export async function opsiJenisHki(_req: Request, res: Response): Promise<Response> {
  const options = SISTER_JENIS_HKI_OPTIONS.map((jenis) => ({
    jenis_hki: jenis,
    auto_kategori: mapJenisHkiToNamaKategori(jenis),
  }));
  return sendSuccess(res, 'Berhasil mengambil 13 opsi jenis HKI standar SISTER.', options);
}

/**
 * GET /api/hki/getDataHki
 */
export async function getDataHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>);
  const search = toOptionalString(req.query.search);
  const jenisFilter = toOptionalString(req.query.jenis_hki);
  const statusFilter = toOptionalInt(req.query.status, 'status');

  const accessWhere: Prisma.HkiWhereInput =
    user.role === Role.Dosen || user.role === Role.Mahasiswa
      ? {
          OR: [
            { user_id: user.user_id },
            { penulis: { some: { user_id: user.user_id } } },
          ],
        }
      : {};

  const where: Prisma.HkiWhereInput = {
    is_deleted: false,
    ...accessWhere,
    ...(jenisFilter ? { jenis_hki: { equals: jenisFilter, mode: 'insensitive' } } : {}),
    ...(statusFilter !== undefined && statusFilter !== null ? { status: statusFilter } : {}),
    ...(search
      ? {
          AND: [
            {
              OR: [
                { judul_hki: { contains: search, mode: 'insensitive' } },
                { nomor_paten: { contains: search, mode: 'insensitive' } },
                { pemberi_paten: { contains: search, mode: 'insensitive' } },
                { jenis_hki: { contains: search, mode: 'insensitive' } },
              ],
            },
          ],
        }
      : {}),
  };

  const [total, list] = await Promise.all([
    prisma.hki.count({ where }),
    prisma.hki.findMany({
      where,
      include: hkiInclude,
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  const enriched = list.map((item) => ({
    ...item,
    ...computeHkiOwnership(item, user),
  }));

  return sendSuccess(res, 'Berhasil mengambil daftar Kekayaan Intelektual (HKI).', enriched, 200, {
    page,
    limit,
    total,
    total_pages: Math.ceil(total / limit),
  });
}

/**
 * GET /api/hki/detailHki/:hkiId
 */
export async function detailHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { hkiId } = req.params;

  const item = await prisma.hki.findFirst({
    where: { hki_id: hkiId, is_deleted: false },
    include: hkiInclude,
  });

  if (!item) {
    throw NotFoundError('Data HKI tidak ditemukan.');
  }

  if (!canViewHki(item, user)) {
    throw ForbiddenError('Anda tidak memiliki hak akses untuk melihat detail HKI ini.');
  }

  return sendSuccess(res, 'Berhasil mengambil detail Kekayaan Intelektual (HKI).', {
    ...item,
    ...computeHkiOwnership(item, user),
  });
}

/**
 * POST /api/hki/addHki
 * Selaras 1:1 dengan payload SISTER (/kekayaan_intelektual).
 * Jika `kategori_id` tidak dikirim, dipetakan otomatis dari `jenis_hki`.
 */
export async function addHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const rawJenisHki = toOptionalString(body.jenis_hki ?? body.jenis_kekayaan_intelektual);
  if (!rawJenisHki) {
    throw BadRequestError("Field 'jenis_hki' wajib diisi.");
  }
  const jenisHki = normalizeAndValidateJenisHki(rawJenisHki);

  const judulHki = toOptionalString(body.judul_hki ?? body.judul);
  if (!judulHki) {
    throw BadRequestError("Field 'judul_hki' wajib diisi.");
  }

  const kategoriId = await resolveKategoriHkiId(
    toOptionalString(body.kategori_id),
    jenisHki
  );

  const penelitianId = toOptionalString(body.penelitian_id ?? body.id_litabmas) ?? null;
  if (penelitianId) {
    const pen = await prisma.penelitian.findFirst({
      where: { penelitian_id: penelitianId, is_deleted: false },
      select: { penelitian_id: true },
    });
    if (!pen) {
      throw BadRequestError('Referensi penelitian_id (aktivitas litabmas) tidak ditemukan.');
    }
  }

  const kategoriCapaianId = await resolveKategoriCapaianId(
    body.kategori_capaian_id,
    'HKI'
  );

  const penulisList = await parseAndValidatePenulis(
    body.penulis,
    user,
    true,
    'Penemu/Inventor'
  );
  const dokumenList = resolveDokumenList(body, files, 'dokumen-hki', {
    isCreate: true,
  })!;

  const created = await prisma.$transaction(async (tx) => {
    return tx.hki.create({
      data: {
        user_id: user.user_id,
        kategori_id: kategoriId,
        kategori_capaian_id: kategoriCapaianId,
        penelitian_id: penelitianId,
        jenis_hki: jenisHki,
        judul_hki: judulHki,
        tgl_terbit_hki:
          toOptionalDate(body.tgl_terbit_hki ?? body.tanggal_rilis, 'tgl_terbit_hki') ?? null,
        nomor_paten: toOptionalString(body.nomor_paten ?? body.nomor_registrasi) ?? null,
        pemberi_paten: toOptionalString(body.pemberi_paten) ?? null,
        penerbit: toOptionalString(body.penerbit) ?? null,
        isbn: toOptionalString(body.isbn) ?? null,
        jumlah_halaman: toOptionalInt(body.jumlah_halaman, 'jumlah_halaman') ?? null,
        tautan_eksternal: toOptionalString(body.tautan_eksternal ?? body.tautan) ?? null,
        keterangan: toOptionalString(body.keterangan ?? body.deskripsi) ?? null,
        status: 0,
        penulis: {
          create: penulisList!.map((p) => ({
            user_id: p.user_id,
            ext_id: p.ext_id,
            urutan: p.urutan,
            afiliasi: p.afiliasi,
            peran: p.peran,
            correspond: p.correspond,
          })),
        },
        dokumen: {
          create: dokumenList.map((d) => ({
            jenis_dokumen_id: d.jenis_dokumen_id,
            nama_dok: d.nama_dok,
            keterangan_dok: d.keterangan,
            tautan_dok: d.tautan_dok,
            file: d.uploadedFilePath,
          })),
        },
      },
      include: hkiInclude,
    });
  });

  return sendSuccess(
    res,
    'Berhasil menambahkan data HKI beserta dokumen pendukung.',
    {
      ...created,
      ...computeHkiOwnership(created, user),
    },
    201
  );
}

/**
 * PUT & PATCH /api/hki/editHki/:hkiId
 */
export async function editHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { hkiId } = req.params;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const existing = await prisma.hki.findFirst({
    where: { hki_id: hkiId, is_deleted: false },
    include: { penulis: true, dokumen: true, kategori: true },
  });

  if (!existing) {
    throw NotFoundError('Data HKI tidak ditemukan.');
  }

  const { is_owner } = computeHkiOwnership(existing, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang memiliki akses untuk mengubah data HKI ini.'
    );
  }

  if (existing.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Data HKI yang sudah disetujui (Approved) tidak dapat diubah kembali.');
  }

  const rawJenisInput = toOptionalString(body.jenis_hki ?? body.jenis_kekayaan_intelektual);
  const nextJenisHki = rawJenisInput
    ? normalizeAndValidateJenisHki(rawJenisInput)
    : existing.jenis_hki;

  let nextKategoriId = existing.kategori_id;
  if (body.kategori_id !== undefined && toOptionalString(body.kategori_id)) {
    nextKategoriId = await resolveKategoriHkiId(toOptionalString(body.kategori_id), nextJenisHki);
  } else if (rawJenisInput && body.kategori_id === undefined) {
    nextKategoriId = await resolveKategoriHkiId(null, nextJenisHki);
  }

  if (body.penelitian_id !== undefined) {
    const penId = toOptionalString(body.penelitian_id);
    if (penId) {
      const pen = await prisma.penelitian.findFirst({
        where: { penelitian_id: penId, is_deleted: false },
        select: { penelitian_id: true },
      });
      if (!pen) {
        throw BadRequestError('Referensi penelitian_id tidak ditemukan.');
      }
    }
  }

  let nextKategoriCapaianId: string | null | undefined = undefined;
  if (body.kategori_capaian_id !== undefined) {
    nextKategoriCapaianId = await resolveKategoriCapaianId(
      body.kategori_capaian_id,
      'HKI'
    );
  }

  const penulisList = await parseAndValidatePenulis(
    body.penulis,
    user,
    false,
    'Penemu/Inventor'
  );
  const incomingDokumen = resolveDokumenList(body, files, 'dokumen-hki', {
    isCreate: false,
  });

  const oldFilesToDelete: string[] = [];
  if (incomingDokumen) {
    const existingDocMap = new Map(existing.dokumen.map((d) => [d.dokumen_id, d]));
    const retainedIds = new Set<string>();

    for (const doc of incomingDokumen) {
      if (doc.dokumen_id) {
        const prev = existingDocMap.get(doc.dokumen_id);
        if (!prev) {
          throw BadRequestError(
            `Dokumen dengan dokumen_id '${doc.dokumen_id}' tidak ditemukan pada data HKI ini.`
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

  const nextStatus = existing.status === 2 ? 0 : existing.status;

  const updated = await prisma.$transaction(async (tx) => {
    if (penulisList) {
      await tx.penulisHki.deleteMany({ where: { hki_id: hkiId } });
      await tx.penulisHki.createMany({
        data: penulisList.map((p) => ({
          hki_id: hkiId,
          user_id: p.user_id,
          ext_id: p.ext_id,
          urutan: p.urutan,
          afiliasi: p.afiliasi,
          peran: p.peran,
          correspond: p.correspond,
        })),
      });
    }

    if (incomingDokumen) {
      const existingDocMap = new Map(existing.dokumen.map((d) => [d.dokumen_id, d]));
      const keepIds = incomingDokumen
        .map((d) => d.dokumen_id)
        .filter((id): id is string => Boolean(id));

      await tx.dokumenHki.deleteMany({
        where: {
          hki_id: hkiId,
          ...(keepIds.length > 0 ? { dokumen_id: { notIn: keepIds } } : {}),
        },
      });

      for (const doc of incomingDokumen) {
        if (doc.dokumen_id) {
          const prev = existingDocMap.get(doc.dokumen_id)!;
          await tx.dokumenHki.update({
            where: { dokumen_id: doc.dokumen_id },
            data: {
              nama_dok: doc.nama_dok,
              jenis_dokumen_id: doc.jenis_dokumen_id,
              keterangan_dok: doc.keterangan,
              tautan_dok: doc.tautan_dok !== null ? doc.tautan_dok : prev.tautan_dok,
              file: doc.uploadedFilePath ?? prev.file,
            },
          });
        } else {
          await tx.dokumenHki.create({
            data: {
              hki_id: hkiId,
              nama_dok: doc.nama_dok,
              jenis_dokumen_id: doc.jenis_dokumen_id,
              keterangan_dok: doc.keterangan,
              tautan_dok: doc.tautan_dok,
              file: doc.uploadedFilePath,
            },
          });
        }
      }
    }

    return tx.hki.update({
      where: { hki_id: hkiId },
      data: {
        kategori_id: nextKategoriId,
        jenis_hki: nextJenisHki,
        ...(nextKategoriCapaianId !== undefined
          ? { kategori_capaian_id: nextKategoriCapaianId }
          : {}),
        ...(body.penelitian_id !== undefined
          ? { penelitian_id: toOptionalString(body.penelitian_id) ?? null }
          : {}),
        ...(body.judul_hki !== undefined || body.judul !== undefined
          ? { judul_hki: toOptionalString(body.judul_hki ?? body.judul) || existing.judul_hki }
          : {}),
        ...(body.tgl_terbit_hki !== undefined
          ? { tgl_terbit_hki: toOptionalDate(body.tgl_terbit_hki, 'tgl_terbit_hki') }
          : {}),
        ...(body.nomor_paten !== undefined
          ? { nomor_paten: toOptionalString(body.nomor_paten) ?? null }
          : {}),
        ...(body.pemberi_paten !== undefined
          ? { pemberi_paten: toOptionalString(body.pemberi_paten) ?? null }
          : {}),
        ...(body.penerbit !== undefined
          ? { penerbit: toOptionalString(body.penerbit) ?? null }
          : {}),
        ...(body.isbn !== undefined ? { isbn: toOptionalString(body.isbn) ?? null } : {}),
        ...(body.jumlah_halaman !== undefined
          ? { jumlah_halaman: toOptionalInt(body.jumlah_halaman, 'jumlah_halaman') }
          : {}),
        ...(body.tautan_eksternal !== undefined
          ? { tautan_eksternal: toOptionalString(body.tautan_eksternal) ?? null }
          : {}),
        ...(body.keterangan !== undefined
          ? { keterangan: toOptionalString(body.keterangan) ?? null }
          : {}),
        status: nextStatus,
      },
      include: hkiInclude,
    });
  });

  await Promise.all(oldFilesToDelete.map((filePath) => deleteStoredFile(filePath)));

  return sendSuccess(res, 'Berhasil memperbarui data HKI.', {
    ...updated,
    ...computeHkiOwnership(updated, user),
  });
}

/**
 * DELETE /api/hki/deleteHki/:hkiId
 */
export async function deleteHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { hkiId } = req.params;

  const existing = await prisma.hki.findFirst({
    where: { hki_id: hkiId, is_deleted: false },
    include: { penulis: true, kategori: true },
  });

  if (!existing) {
    throw NotFoundError('Data HKI tidak ditemukan.');
  }

  const { is_owner } = computeHkiOwnership(existing, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang memiliki akses untuk menghapus data HKI ini.'
    );
  }

  if (existing.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError(
      'Data HKI yang sudah disetujui (Approved) tidak dapat dihapus oleh pengusul.'
    );
  }

  await prisma.$transaction(async (tx) => {
    if (existing.status === 1 && existing.kategori.point > 0) {
      const internalIds = [
        existing.user_id,
        ...existing.penulis.map((p) => p.user_id),
      ];
      await withdrawPointsTx(tx, internalIds, existing.kategori.point);
    }

    await tx.hki.update({
      where: { hki_id: hkiId },
      data: {
        is_deleted: true,
        deleted_at: new Date(),
      },
    });
  });

  return sendSuccess(res, 'Data HKI berhasil dihapus.', { hki_id: hkiId });
}

// ============================================================================
// CRUD DOKUMEN HKI
// ============================================================================

export async function addDokumenHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const hkiId = toOptionalString(body.hki_id);
  if (!hkiId) {
    throw BadRequestError("Field 'hki_id' wajib diisi.");
  }

  const hki = await prisma.hki.findFirst({
    where: { hki_id: hkiId, is_deleted: false },
    include: { penulis: true },
  });

  if (!hki) {
    throw NotFoundError('Data HKI tidak ditemukan.');
  }

  const { is_owner } = computeHkiOwnership(hki, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang dapat menambah dokumen HKI.'
    );
  }

  if (hki.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Data HKI yang sudah disetujui tidak dapat ditambah dokumen.');
  }

  const namaDok = toOptionalString(body.nama_dok);
  if (!namaDok) {
    throw BadRequestError("Field 'nama_dok' wajib diisi.");
  }

  const uploadedFile = files[0];
  const filePath = uploadedFile
    ? toStoredPublicPath('dokumen-hki', uploadedFile.filename)
    : null;
  const tautanDok = toOptionalString(body.tautan_dok) ?? null;

  if (!filePath && !tautanDok) {
    throw BadRequestError(
      "Wajib melampirkan minimal salah satu antara berkas 'file' atau 'tautan_dok'."
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    if (hki.status === 2) {
      await tx.hki.update({
        where: { hki_id: hkiId },
        data: { status: 0 },
      });
    }

    return tx.dokumenHki.create({
      data: {
        hki_id: hkiId,
        jenis_dokumen_id: toOptionalInt(body.jenis_dokumen_id, 'jenis_dokumen_id') ?? null,
        nama_dok: namaDok,
        keterangan_dok: toOptionalString(body.keterangan_dok ?? body.keterangan) ?? null,
        tautan_dok: tautanDok,
        file: filePath,
      },
      include: { jenis_dokumen: true },
    });
  });

  return sendSuccess(res, 'Berhasil menambahkan dokumen HKI.', created, 201);
}

export async function detailDokumenHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;

  const doc = await prisma.dokumenHki.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      jenis_dokumen: true,
      hki: {
        include: { penulis: true },
      },
    },
  });

  if (!doc || doc.hki.is_deleted) {
    throw NotFoundError('Dokumen HKI tidak ditemukan.');
  }

  if (!canViewHki(doc.hki, user)) {
    throw ForbiddenError('Anda tidak memiliki hak akses untuk melihat dokumen ini.');
  }

  const { hki: _h, ...docData } = doc;
  return sendSuccess(res, 'Berhasil mengambil detail dokumen HKI.', docData);
}

export async function editDokumenHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const doc = await prisma.dokumenHki.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      hki: {
        include: { penulis: true },
      },
    },
  });

  if (!doc || doc.hki.is_deleted) {
    throw NotFoundError('Dokumen HKI tidak ditemukan.');
  }

  const { is_owner } = computeHkiOwnership(doc.hki, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang dapat mengubah dokumen HKI.'
    );
  }

  if (doc.hki.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Dokumen pada data HKI yang sudah disetujui tidak dapat diubah.');
  }

  const uploadedFile = files[0];
  const nextFile = uploadedFile
    ? toStoredPublicPath('dokumen-hki', uploadedFile.filename)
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
    if (doc.hki.status === 2) {
      await tx.hki.update({
        where: { hki_id: doc.hki_id },
        data: { status: 0 },
      });
    }

    return tx.dokumenHki.update({
      where: { dokumen_id: dokumenId },
      data: {
        ...(body.nama_dok !== undefined
          ? { nama_dok: toOptionalString(body.nama_dok) || doc.nama_dok }
          : {}),
        ...(body.jenis_dokumen_id !== undefined
          ? { jenis_dokumen_id: toOptionalInt(body.jenis_dokumen_id, 'jenis_dokumen_id') }
          : {}),
        ...(body.keterangan_dok !== undefined || body.keterangan !== undefined
          ? { keterangan_dok: toOptionalString(body.keterangan_dok ?? body.keterangan) ?? null }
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

  return sendSuccess(res, 'Berhasil memperbarui dokumen HKI.', updated);
}

export async function deleteDokumenHki(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;

  const doc = await prisma.dokumenHki.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      hki: {
        include: { penulis: true },
      },
    },
  });

  if (!doc || doc.hki.is_deleted) {
    throw NotFoundError('Dokumen HKI tidak ditemukan.');
  }

  const { is_owner } = computeHkiOwnership(doc.hki, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang dapat menghapus dokumen HKI.'
    );
  }

  if (doc.hki.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Dokumen pada data HKI yang sudah disetujui tidak dapat dihapus.');
  }

  const docCount = await prisma.dokumenHki.count({
    where: { hki_id: doc.hki_id },
  });
  if (docCount <= 1) {
    throw BadRequestError('Minimal wajib terdapat 1 dokumen pada setiap data HKI.');
  }

  await prisma.dokumenHki.delete({ where: { dokumen_id: dokumenId } });
  if (doc.file) {
    await deleteStoredFile(doc.file);
  }

  return sendSuccess(res, 'Dokumen HKI berhasil dihapus.', { dokumen_id: dokumenId });
}
