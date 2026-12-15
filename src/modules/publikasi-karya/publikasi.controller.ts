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
  publikasiInclude,
  resolveKategoriCapaianId,
} from './publikasi.helper';

function computeKaryaOwnership(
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

function canViewKarya(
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
 * GET /api/publikasi-karya/getPublikasi
 */
export async function getPublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>);
  const search = toOptionalString(req.query.search);
  const jenisFilter = toOptionalString(req.query.jenis);
  const statusFilter = toOptionalInt(req.query.status, 'status');

  const accessWhere: Prisma.PublikasiKaryaWhereInput =
    user.role === Role.Dosen || user.role === Role.Mahasiswa
      ? {
          OR: [
            { user_id: user.user_id },
            { penulis: { some: { user_id: user.user_id } } },
          ],
        }
      : {};

  const where: Prisma.PublikasiKaryaWhereInput = {
    is_deleted: false,
    ...accessWhere,
    ...(jenisFilter ? { jenis: { equals: jenisFilter.toUpperCase(), mode: 'insensitive' } } : {}),
    ...(statusFilter !== undefined && statusFilter !== null ? { status: statusFilter } : {}),
    ...(search
      ? {
          AND: [
            {
              OR: [
                { judul_artikel: { contains: search, mode: 'insensitive' } },
                { nama_jurnal: { contains: search, mode: 'insensitive' } },
                { doi: { contains: search, mode: 'insensitive' } },
                { penerbit: { contains: search, mode: 'insensitive' } },
              ],
            },
          ],
        }
      : {}),
  };

  const [total, list] = await Promise.all([
    prisma.publikasiKarya.count({ where }),
    prisma.publikasiKarya.findMany({
      where,
      include: publikasiInclude,
      orderBy: { created_at: 'desc' },
      skip,
      take: limit,
    }),
  ]);

  const enriched = list.map((item) => ({
    ...item,
    ...computeKaryaOwnership(item, user),
  }));

  return sendSuccess(res, 'Berhasil mengambil daftar publikasi karya.', enriched, 200, {
    page,
    limit,
    total,
    total_pages: Math.ceil(total / limit),
  });
}

/**
 * GET /api/publikasi-karya/detailPublikasi/:publikasiId
 */
export async function detailPublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { publikasiId } = req.params;

  const item = await prisma.publikasiKarya.findFirst({
    where: { publikasi_id: publikasiId, is_deleted: false },
    include: publikasiInclude,
  });

  if (!item) {
    throw NotFoundError('Data publikasi karya tidak ditemukan.');
  }

  if (!canViewKarya(item, user)) {
    throw ForbiddenError('Anda tidak memiliki hak akses untuk melihat detail publikasi ini.');
  }

  return sendSuccess(res, 'Berhasil mengambil detail publikasi karya.', {
    ...item,
    ...computeKaryaOwnership(item, user),
  });
}

/**
 * POST /api/publikasi-karya/addPublikasi
 */
export async function addPublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const kategoriId = toOptionalString(body.kategori_id);
  if (!kategoriId) {
    throw BadRequestError("Field 'kategori_id' wajib diisi.");
  }

  const kategori = await prisma.kategoriPublikasi.findUnique({ where: { id: kategoriId } });
  if (!kategori) {
    throw NotFoundError('Kategori publikasi tidak ditemukan.');
  }

  const syncedJenis = kategori.nama_kategori.toUpperCase();
  const inputJenis = toOptionalString(body.jenis);
  if (inputJenis && inputJenis.toUpperCase() !== syncedJenis) {
    throw BadRequestError(
      `Field 'jenis' ('${inputJenis}') tidak sesuai dengan kategori_publikasi yang dipilih ('${syncedJenis}').`
    );
  }

  const judulArtikel = toOptionalString(body.judul_artikel);
  if (!judulArtikel) {
    throw BadRequestError("Field 'judul_artikel' wajib diisi.");
  }

  const penerbit = toOptionalString(body.penerbit) ?? null;
  let namaJurnal = toOptionalString(body.nama_jurnal) ?? null;

  if (syncedJenis === 'BUKU') {
    if (!penerbit) {
      throw BadRequestError("Untuk publikasi berjenis 'BUKU', field 'penerbit' wajib diisi.");
    }
    if (!namaJurnal) {
      namaJurnal = penerbit || '-';
    }
  } else {
    if (!namaJurnal) {
      throw BadRequestError(`Untuk publikasi berjenis '${syncedJenis}', field 'nama_jurnal' wajib diisi.`);
    }
  }

  const doi = toOptionalString(body.doi) ?? null;
  if (doi) {
    const duplicateDoi = await prisma.publikasiKarya.findFirst({
      where: {
        doi: { equals: doi, mode: 'insensitive' },
        is_deleted: false,
      },
      select: { publikasi_id: true },
    });
    if (duplicateDoi) {
      throw BadRequestError(`DOI '${doi}' sudah terdaftar pada publikasi karya aktif lainnya.`);
    }
  }

  const penelitianId = toOptionalString(body.penelitian_id) ?? null;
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
    'PUBLIKASI'
  );

  const penulisList = await parseAndValidatePenulis(body.penulis, user, true, 'Penulis');
  const dokumenList = resolveDokumenList(body, files, 'dokumen-publikasi-karya', {
    isCreate: true,
  })!;

  const created = await prisma.$transaction(async (tx) => {
    return tx.publikasiKarya.create({
      data: {
        user_id: user.user_id,
        kategori_id: kategoriId,
        kategori_capaian_id: kategoriCapaianId,
        penelitian_id: penelitianId,
        jenis: syncedJenis,
        judul_artikel: judulArtikel,
        nama_jurnal: namaJurnal!,
        tautan_jurnal: toOptionalString(body.tautan_jurnal) ?? null,
        tgl_terbit: toOptionalDate(body.tgl_terbit, 'tgl_terbit') ?? null,
        volume: toOptionalString(body.volume) ?? null,
        nomor: toOptionalString(body.nomor) ?? null,
        halaman: toOptionalString(body.halaman) ?? null,
        jumlah_halaman: toOptionalInt(body.jumlah_halaman, 'jumlah_halaman') ?? null,
        penerbit,
        doi,
        issn: toOptionalString(body.issn) ?? null,
        e_issn: toOptionalString(body.e_issn) ?? null,
        isbn: toOptionalString(body.isbn) ?? null,
        tautan_eksternal: toOptionalString(body.tautan_eksternal) ?? null,
        keterangan: toOptionalString(body.keterangan) ?? null,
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
      include: publikasiInclude,
    });
  });

  return sendSuccess(
    res,
    'Berhasil menambahkan publikasi karya beserta dokumen pendukung.',
    {
      ...created,
      ...computeKaryaOwnership(created, user),
    },
    201
  );
}

/**
 * PUT & PATCH /api/publikasi-karya/editPublikasi/:publikasiId
 */
export async function editPublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { publikasiId } = req.params;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const existing = await prisma.publikasiKarya.findFirst({
    where: { publikasi_id: publikasiId, is_deleted: false },
    include: { penulis: true, dokumen: true, kategori: true },
  });

  if (!existing) {
    throw NotFoundError('Data publikasi karya tidak ditemukan.');
  }

  const { is_owner } = computeKaryaOwnership(existing, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang memiliki akses untuk mengubah publikasi karya ini.'
    );
  }

  if (existing.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError(
      'Publikasi karya yang sudah disetujui (Approved) tidak dapat diubah kembali.'
    );
  }

  const nextKategoriId = toOptionalString(body.kategori_id) ?? existing.kategori_id;
  const kategori = await prisma.kategoriPublikasi.findUnique({ where: { id: nextKategoriId } });
  if (!kategori) {
    throw NotFoundError('Kategori publikasi tidak ditemukan.');
  }

  const syncedJenis = kategori.nama_kategori.toUpperCase();
  const inputJenis = toOptionalString(body.jenis);
  if (inputJenis && inputJenis.toUpperCase() !== syncedJenis) {
    throw BadRequestError(
      `Field 'jenis' ('${inputJenis}') tidak sesuai dengan kategori_publikasi ('${syncedJenis}').`
    );
  }

  const nextPenerbit =
    body.penerbit !== undefined ? toOptionalString(body.penerbit) ?? null : existing.penerbit;
  let nextNamaJurnal =
    body.nama_jurnal !== undefined
      ? toOptionalString(body.nama_jurnal) ?? null
      : existing.nama_jurnal;

  if (syncedJenis === 'BUKU') {
    if (!nextPenerbit) {
      throw BadRequestError("Untuk publikasi berjenis 'BUKU', field 'penerbit' wajib diisi.");
    }
    if (!nextNamaJurnal) {
      nextNamaJurnal = nextPenerbit || '-';
    }
  } else if (!nextNamaJurnal) {
    throw BadRequestError(
      `Untuk publikasi berjenis '${syncedJenis}', field 'nama_jurnal' wajib diisi.`
    );
  }

  const nextDoi = body.doi !== undefined ? toOptionalString(body.doi) ?? null : existing.doi;
  if (nextDoi) {
    const duplicateDoi = await prisma.publikasiKarya.findFirst({
      where: {
        doi: { equals: nextDoi, mode: 'insensitive' },
        is_deleted: false,
        publikasi_id: { not: publikasiId },
      },
      select: { publikasi_id: true },
    });
    if (duplicateDoi) {
      throw BadRequestError(`DOI '${nextDoi}' sudah terdaftar pada publikasi karya aktif lainnya.`);
    }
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
      'PUBLIKASI'
    );
  }

  const penulisList = await parseAndValidatePenulis(body.penulis, user, false, 'Penulis');
  const incomingDokumen = resolveDokumenList(body, files, 'dokumen-publikasi-karya', {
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
            `Dokumen dengan dokumen_id '${doc.dokumen_id}' tidak ditemukan pada publikasi ini.`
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

  // Kembalikan status = 2 (Ditolak) menjadi 0 (Proses) ketika diperbaiki
  const nextStatus = existing.status === 2 ? 0 : existing.status;

  const updated = await prisma.$transaction(async (tx) => {
    if (penulisList) {
      await tx.penulisPublikasi.deleteMany({ where: { publikasi_id: publikasiId } });
      await tx.penulisPublikasi.createMany({
        data: penulisList.map((p) => ({
          publikasi_id: publikasiId,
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

      await tx.dokumenPublikasi.deleteMany({
        where: {
          publikasi_id: publikasiId,
          ...(keepIds.length > 0 ? { dokumen_id: { notIn: keepIds } } : {}),
        },
      });

      for (const doc of incomingDokumen) {
        if (doc.dokumen_id) {
          const prev = existingDocMap.get(doc.dokumen_id)!;
          await tx.dokumenPublikasi.update({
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
          await tx.dokumenPublikasi.create({
            data: {
              publikasi_id: publikasiId,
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

    return tx.publikasiKarya.update({
      where: { publikasi_id: publikasiId },
      data: {
        kategori_id: nextKategoriId,
        jenis: syncedJenis,
        ...(nextKategoriCapaianId !== undefined
          ? { kategori_capaian_id: nextKategoriCapaianId }
          : {}),
        ...(body.penelitian_id !== undefined
          ? { penelitian_id: toOptionalString(body.penelitian_id) ?? null }
          : {}),
        ...(body.judul_artikel !== undefined
          ? { judul_artikel: toOptionalString(body.judul_artikel) || existing.judul_artikel }
          : {}),
        nama_jurnal: nextNamaJurnal!,
        ...(body.tautan_jurnal !== undefined
          ? { tautan_jurnal: toOptionalString(body.tautan_jurnal) ?? null }
          : {}),
        ...(body.tgl_terbit !== undefined
          ? { tgl_terbit: toOptionalDate(body.tgl_terbit, 'tgl_terbit') }
          : {}),
        ...(body.volume !== undefined ? { volume: toOptionalString(body.volume) ?? null } : {}),
        ...(body.nomor !== undefined ? { nomor: toOptionalString(body.nomor) ?? null } : {}),
        ...(body.halaman !== undefined ? { halaman: toOptionalString(body.halaman) ?? null } : {}),
        ...(body.jumlah_halaman !== undefined
          ? { jumlah_halaman: toOptionalInt(body.jumlah_halaman, 'jumlah_halaman') }
          : {}),
        penerbit: nextPenerbit,
        doi: nextDoi,
        ...(body.issn !== undefined ? { issn: toOptionalString(body.issn) ?? null } : {}),
        ...(body.e_issn !== undefined ? { e_issn: toOptionalString(body.e_issn) ?? null } : {}),
        ...(body.isbn !== undefined ? { isbn: toOptionalString(body.isbn) ?? null } : {}),
        ...(body.tautan_eksternal !== undefined
          ? { tautan_eksternal: toOptionalString(body.tautan_eksternal) ?? null }
          : {}),
        ...(body.keterangan !== undefined
          ? { keterangan: toOptionalString(body.keterangan) ?? null }
          : {}),
        status: nextStatus,
      },
      include: publikasiInclude,
    });
  });

  await Promise.all(oldFilesToDelete.map((filePath) => deleteStoredFile(filePath)));

  return sendSuccess(res, 'Berhasil memperbarui data publikasi karya.', {
    ...updated,
    ...computeKaryaOwnership(updated, user),
  });
}

/**
 * DELETE /api/publikasi-karya/deletePublikasi/:publikasiId
 */
export async function deletePublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { publikasiId } = req.params;

  const existing = await prisma.publikasiKarya.findFirst({
    where: { publikasi_id: publikasiId, is_deleted: false },
    include: { penulis: true, kategori: true },
  });

  if (!existing) {
    throw NotFoundError('Data publikasi karya tidak ditemukan.');
  }

  const { is_owner } = computeKaryaOwnership(existing, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang memiliki akses untuk menghapus publikasi karya ini.'
    );
  }

  if (existing.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError(
      'Publikasi karya yang sudah disetujui (Approved) tidak dapat dihapus oleh pengusul.'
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

    await tx.publikasiKarya.update({
      where: { publikasi_id: publikasiId },
      data: {
        is_deleted: true,
        deleted_at: new Date(),
      },
    });
  });

  return sendSuccess(res, 'Publikasi karya berhasil dihapus.', {
    publikasi_id: publikasiId,
  });
}

// ============================================================================
// CRUD DOKUMEN PUBLIKASI KARYA
// ============================================================================

export async function addDokumenPublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const publikasiId = toOptionalString(body.publikasi_id);
  if (!publikasiId) {
    throw BadRequestError("Field 'publikasi_id' wajib diisi.");
  }

  const publikasi = await prisma.publikasiKarya.findFirst({
    where: { publikasi_id: publikasiId, is_deleted: false },
    include: { penulis: true },
  });

  if (!publikasi) {
    throw NotFoundError('Data publikasi karya tidak ditemukan.');
  }

  const { is_owner } = computeKaryaOwnership(publikasi, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang dapat menambah dokumen publikasi.'
    );
  }

  if (publikasi.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Publikasi karya yang sudah disetujui tidak dapat ditambah dokumen.');
  }

  const namaDok = toOptionalString(body.nama_dok);
  if (!namaDok) {
    throw BadRequestError("Field 'nama_dok' wajib diisi.");
  }

  const uploadedFile = files[0];
  const filePath = uploadedFile
    ? toStoredPublicPath('dokumen-publikasi-karya', uploadedFile.filename)
    : null;
  const tautanDok = toOptionalString(body.tautan_dok) ?? null;

  if (!filePath && !tautanDok) {
    throw BadRequestError(
      "Wajib melampirkan minimal salah satu antara berkas 'file' atau 'tautan_dok'."
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    if (publikasi.status === 2) {
      await tx.publikasiKarya.update({
        where: { publikasi_id: publikasiId },
        data: { status: 0 },
      });
    }

    return tx.dokumenPublikasi.create({
      data: {
        publikasi_id: publikasiId,
        jenis_dokumen_id: toOptionalInt(body.jenis_dokumen_id, 'jenis_dokumen_id') ?? null,
        nama_dok: namaDok,
        keterangan_dok: toOptionalString(body.keterangan_dok ?? body.keterangan) ?? null,
        tautan_dok: tautanDok,
        file: filePath,
      },
      include: { jenis_dokumen: true },
    });
  });

  return sendSuccess(res, 'Berhasil menambahkan dokumen publikasi karya.', created, 201);
}

export async function detailDokumenPublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;

  const doc = await prisma.dokumenPublikasi.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      jenis_dokumen: true,
      publikasi: {
        include: { penulis: true },
      },
    },
  });

  if (!doc || doc.publikasi.is_deleted) {
    throw NotFoundError('Dokumen publikasi tidak ditemukan.');
  }

  if (!canViewKarya(doc.publikasi, user)) {
    throw ForbiddenError('Anda tidak memiliki hak akses untuk melihat dokumen ini.');
  }

  const { publikasi: _pub, ...docData } = doc;
  return sendSuccess(res, 'Berhasil mengambil detail dokumen publikasi.', docData);
}

export async function editDokumenPublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;
  const body = req.body as Record<string, unknown>;
  const files = extractMulterFiles(req.files);

  const doc = await prisma.dokumenPublikasi.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      publikasi: {
        include: { penulis: true },
      },
    },
  });

  if (!doc || doc.publikasi.is_deleted) {
    throw NotFoundError('Dokumen publikasi tidak ditemukan.');
  }

  const { is_owner } = computeKaryaOwnership(doc.publikasi, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang dapat mengubah dokumen publikasi.'
    );
  }

  if (doc.publikasi.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Dokumen pada publikasi yang sudah disetujui tidak dapat diubah.');
  }

  const uploadedFile = files[0];
  const nextFile = uploadedFile
    ? toStoredPublicPath('dokumen-publikasi-karya', uploadedFile.filename)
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
    if (doc.publikasi.status === 2) {
      await tx.publikasiKarya.update({
        where: { publikasi_id: doc.publikasi_id },
        data: { status: 0 },
      });
    }

    return tx.dokumenPublikasi.update({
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

  return sendSuccess(res, 'Berhasil memperbarui dokumen publikasi karya.', updated);
}

export async function deleteDokumenPublikasi(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { dokumenId } = req.params;

  const doc = await prisma.dokumenPublikasi.findUnique({
    where: { dokumen_id: dokumenId },
    include: {
      publikasi: {
        include: { penulis: true },
      },
    },
  });

  if (!doc || doc.publikasi.is_deleted) {
    throw NotFoundError('Dokumen publikasi tidak ditemukan.');
  }

  const { is_owner } = computeKaryaOwnership(doc.publikasi, user);
  if (!is_owner) {
    throw ForbiddenError(
      'Hanya Pembuat atau Corresponding Author yang dapat menghapus dokumen publikasi.'
    );
  }

  if (doc.publikasi.status === 1 && user.role !== Role.Admin) {
    throw ForbiddenError('Dokumen pada publikasi yang sudah disetujui tidak dapat dihapus.');
  }

  const docCount = await prisma.dokumenPublikasi.count({
    where: { publikasi_id: doc.publikasi_id },
  });
  if (docCount <= 1) {
    throw BadRequestError('Minimal wajib terdapat 1 dokumen pada setiap publikasi karya.');
  }

  await prisma.dokumenPublikasi.delete({ where: { dokumen_id: dokumenId } });
  if (doc.file) {
    await deleteStoredFile(doc.file);
  }

  return sendSuccess(res, 'Dokumen publikasi berhasil dihapus.', { dokumen_id: dokumenId });
}
