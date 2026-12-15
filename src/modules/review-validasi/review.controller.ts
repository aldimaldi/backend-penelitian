import { Request, Response } from 'express';
import {
  KeputusanReview,
  prisma,
  Prisma,
  Role,
  TargetModulReview,
} from '../../config/prisma';
import { AuthUser } from '../../middlewares/auth.middleware';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { getPagination, toOptionalInt, toOptionalString } from '../../utils/parse.helper';
import { distributePointsTx, withdrawPointsTx } from '../../utils/points.helper';
import { sendSuccess } from '../../utils/response';
import { hkiInclude } from '../hki/hki.helper';
import { penelitianInclude } from '../penelitian/penelitian.helper';
import { publikasiInclude } from '../publikasi-karya/publikasi.helper';
import {
  approveReviewSchema,
  commentReviewSchema,
  rejectReviewSchema,
} from './review.validation';

type NormalizedModul = 'penelitian' | 'publikasi-karya' | 'hki';

function parseModulParam(rawModul: string): {
  key: NormalizedModul;
  enumVal: TargetModulReview;
} {
  const lower = (rawModul || '').trim().toLowerCase();
  if (lower === 'penelitian') {
    return { key: 'penelitian', enumVal: TargetModulReview.PENELITIAN };
  }
  if (lower === 'publikasi-karya' || lower === 'publikasi') {
    return { key: 'publikasi-karya', enumVal: TargetModulReview.PUBLIKASI };
  }
  if (lower === 'hki') {
    return { key: 'hki', enumVal: TargetModulReview.HKI };
  }
  throw BadRequestError(
    `Parameter modul '${rawModul}' tidak valid. Gunakan: 'penelitian', 'publikasi-karya', atau 'hki'.`
  );
}

function getRoleSaatAksi(user: AuthUser): string {
  return user.role;
}

function assertNoConflictOfInterest(
  _user: AuthUser,
  _creatorUserId: string,
  _memberOrAuthorIds: Array<string | null | undefined>
): void {
  // Reviewer kini dikelola murni sebagai Role tersendiri (LPPM / Reviewer / Admin)
}

function parseRolePengusulFilter(rawRole: string | null | undefined): Role | undefined {
  if (!rawRole) return undefined;
  const cleaned = rawRole.trim().toLowerCase();
  if (cleaned === 'dosen') return Role.Dosen;
  if (cleaned === 'mahasiswa') return Role.Mahasiswa;
  throw BadRequestError("Filter 'role_pengusul' hanya boleh bernilai 'Dosen' atau 'Mahasiswa'.");
}

// ============================================================================
// 1. DAFTAR ANTREAN & RIWAYAT REVIEW PER MODUL
// ============================================================================

/**
 * GET /api/review/penelitian
 */
export async function listReviewPenelitian(req: Request, res: Response): Promise<Response> {
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>);
  const statusFilter = toOptionalInt(req.query.status, 'status');
  const search = toOptionalString(req.query.search);
  const rolePengusul = parseRolePengusulFilter(toOptionalString(req.query.role_pengusul));

  const where: Prisma.PenelitianWhereInput = {
    is_deleted: false,
    ...(statusFilter !== undefined && statusFilter !== null ? { status: statusFilter } : {}),
    ...(rolePengusul ? { creator: { role: rolePengusul } } : {}),
    ...(search
      ? {
          OR: [
            { judul_kegiatan: { contains: search, mode: 'insensitive' } },
            { lokasi_kegiatan: { contains: search, mode: 'insensitive' } },
            { creator: { profile: { nama_lengkap: { contains: search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };

  const [total, list] = await Promise.all([
    prisma.penelitian.count({ where }),
    prisma.penelitian.findMany({
      where,
      include: penelitianInclude,
      orderBy: [{ status: 'asc' }, { updated_at: 'desc' }],
      skip,
      take: limit,
    }),
  ]);

  return sendSuccess(
    res,
    'Berhasil mengambil daftar pengajuan penelitian untuk direview.',
    list,
    200,
    { page, limit, total, total_pages: Math.ceil(total / limit) }
  );
}

/**
 * GET /api/review/publikasi-karya
 */
export async function listReviewPublikasi(req: Request, res: Response): Promise<Response> {
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>);
  const statusFilter = toOptionalInt(req.query.status, 'status');
  const search = toOptionalString(req.query.search);
  const jenisFilter = toOptionalString(req.query.jenis);
  const rolePengusul = parseRolePengusulFilter(toOptionalString(req.query.role_pengusul));

  const where: Prisma.PublikasiKaryaWhereInput = {
    is_deleted: false,
    ...(statusFilter !== undefined && statusFilter !== null ? { status: statusFilter } : {}),
    ...(jenisFilter ? { jenis: { equals: jenisFilter.toUpperCase(), mode: 'insensitive' } } : {}),
    ...(rolePengusul ? { creator: { role: rolePengusul } } : {}),
    ...(search
      ? {
          OR: [
            { judul_artikel: { contains: search, mode: 'insensitive' } },
            { nama_jurnal: { contains: search, mode: 'insensitive' } },
            { doi: { contains: search, mode: 'insensitive' } },
            { creator: { profile: { nama_lengkap: { contains: search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };

  const [total, list] = await Promise.all([
    prisma.publikasiKarya.count({ where }),
    prisma.publikasiKarya.findMany({
      where,
      include: publikasiInclude,
      orderBy: [{ status: 'asc' }, { updated_at: 'desc' }],
      skip,
      take: limit,
    }),
  ]);

  return sendSuccess(
    res,
    'Berhasil mengambil daftar pengajuan publikasi karya untuk direview.',
    list,
    200,
    { page, limit, total, total_pages: Math.ceil(total / limit) }
  );
}

/**
 * GET /api/review/hki
 */
export async function listReviewHki(req: Request, res: Response): Promise<Response> {
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>);
  const statusFilter = toOptionalInt(req.query.status, 'status');
  const search = toOptionalString(req.query.search);
  const jenisFilter = toOptionalString(req.query.jenis_hki);
  const rolePengusul = parseRolePengusulFilter(toOptionalString(req.query.role_pengusul));

  const where: Prisma.HkiWhereInput = {
    is_deleted: false,
    ...(statusFilter !== undefined && statusFilter !== null ? { status: statusFilter } : {}),
    ...(jenisFilter ? { jenis_hki: { equals: jenisFilter, mode: 'insensitive' } } : {}),
    ...(rolePengusul ? { creator: { role: rolePengusul } } : {}),
    ...(search
      ? {
          OR: [
            { judul_hki: { contains: search, mode: 'insensitive' } },
            { nomor_paten: { contains: search, mode: 'insensitive' } },
            { jenis_hki: { contains: search, mode: 'insensitive' } },
            { creator: { profile: { nama_lengkap: { contains: search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };

  const [total, list] = await Promise.all([
    prisma.hki.count({ where }),
    prisma.hki.findMany({
      where,
      include: hkiInclude,
      orderBy: [{ status: 'asc' }, { updated_at: 'desc' }],
      skip,
      take: limit,
    }),
  ]);

  return sendSuccess(
    res,
    'Berhasil mengambil daftar pengajuan HKI untuk direview.',
    list,
    200,
    { page, limit, total, total_pages: Math.ceil(total / limit) }
  );
}

// ============================================================================
// 2. KOMENTAR REVIEW TANPA MENGUBAH STATUS
// ============================================================================

/**
 * POST /api/review/:modul/:targetId/comment
 */
export async function addReviewComment(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { modul, targetId } = req.params;
  const { key, enumVal } = parseModulParam(modul);
  const { catatan, skor } = commentReviewSchema.parse(req.body);
  const roleSaatAksi = getRoleSaatAksi(user);

  if (key === 'penelitian') {
    const item = await prisma.penelitian.findFirst({
      where: { penelitian_id: targetId, is_deleted: false },
      include: { anggota: true },
    });
    if (!item) throw NotFoundError('Data penelitian tidak ditemukan.');

    assertNoConflictOfInterest(
      user,
      item.user_id,
      item.anggota.map((a) => a.user_id)
    );

    const log = await prisma.$transaction(async (tx) => {
      await tx.penelitian.update({
        where: { penelitian_id: targetId },
        data: { catatan_verifikasi: catatan },
      });

      return tx.reviewLog.create({
        data: {
          modul: enumVal,
          penelitian_id: targetId,
          reviewer_id: user.user_id,
          role_saat_aksi: roleSaatAksi,
          keputusan: KeputusanReview.KOMENTAR,
          skor: skor ?? null,
          catatan,
        },
        include: {
          reviewer: { select: { user_id: true, email: true, role: true, profile: true } },
        },
      });
    });

    return sendSuccess(res, 'Catatan review penelitian berhasil ditambahkan.', log, 201);
  }

  if (key === 'publikasi-karya') {
    const item = await prisma.publikasiKarya.findFirst({
      where: { publikasi_id: targetId, is_deleted: false },
      include: { penulis: true },
    });
    if (!item) throw NotFoundError('Data publikasi karya tidak ditemukan.');

    assertNoConflictOfInterest(
      user,
      item.user_id,
      item.penulis.map((p) => p.user_id)
    );

    const log = await prisma.$transaction(async (tx) => {
      await tx.publikasiKarya.update({
        where: { publikasi_id: targetId },
        data: { catatan_verifikasi: catatan },
      });

      return tx.reviewLog.create({
        data: {
          modul: enumVal,
          publikasi_id: targetId,
          reviewer_id: user.user_id,
          role_saat_aksi: roleSaatAksi,
          keputusan: KeputusanReview.KOMENTAR,
          skor: skor ?? null,
          catatan,
        },
        include: {
          reviewer: { select: { user_id: true, email: true, role: true, profile: true } },
        },
      });
    });

    return sendSuccess(res, 'Catatan review publikasi karya berhasil ditambahkan.', log, 201);
  }

  const item = await prisma.hki.findFirst({
    where: { hki_id: targetId, is_deleted: false },
    include: { penulis: true },
  });
  if (!item) throw NotFoundError('Data HKI tidak ditemukan.');

  assertNoConflictOfInterest(
    user,
    item.user_id,
    item.penulis.map((p) => p.user_id)
  );

  const log = await prisma.$transaction(async (tx) => {
    await tx.hki.update({
      where: { hki_id: targetId },
      data: { catatan_verifikasi: catatan },
    });

    return tx.reviewLog.create({
      data: {
        modul: enumVal,
        hki_id: targetId,
        reviewer_id: user.user_id,
        role_saat_aksi: roleSaatAksi,
        keputusan: KeputusanReview.KOMENTAR,
        skor: skor ?? null,
        catatan,
      },
      include: {
        reviewer: { select: { user_id: true, email: true, role: true, profile: true } },
      },
    });
  });

  return sendSuccess(res, 'Catatan review HKI berhasil ditambahkan.', log, 201);
}

// ============================================================================
// 3. APPROVE PENGAJUAN (STATUS = 1 + DISTRIBUSI POIN ATOMIK)
// ============================================================================

/**
 * PATCH /api/review/:modul/:targetId/approve
 */
export async function approveSubmission(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { modul, targetId } = req.params;
  const { key, enumVal } = parseModulParam(modul);
  const { catatan, skor, point: overridePoint } = approveReviewSchema.parse(req.body ?? {});
  const roleSaatAksi = getRoleSaatAksi(user);
  const now = new Date();

  if (key === 'penelitian') {
    const item = await prisma.penelitian.findFirst({
      where: { penelitian_id: targetId, is_deleted: false },
      include: { anggota: true },
    });
    if (!item) throw NotFoundError('Data penelitian tidak ditemukan.');

    assertNoConflictOfInterest(
      user,
      item.user_id,
      item.anggota.map((a) => a.user_id)
    );

    if (item.status === 1) {
      throw BadRequestError(
        'Data penelitian ini sudah berstatus Diterima (Approved). Poin tidak dapat didistribusikan ganda.'
      );
    }

    const effectivePoint = overridePoint !== undefined ? overridePoint : item.point;
    const internalIds = [item.user_id, ...item.anggota.map((a) => a.user_id)];

    const result = await prisma.$transaction(async (tx) => {
      const recipients = await distributePointsTx(tx, internalIds, effectivePoint);

      await tx.reviewLog.create({
        data: {
          modul: enumVal,
          penelitian_id: targetId,
          reviewer_id: user.user_id,
          role_saat_aksi: roleSaatAksi,
          keputusan: KeputusanReview.APPROVE,
          skor: skor ?? null,
          catatan: catatan ?? 'Pengajuan penelitian disetujui.',
        },
      });

      const updated = await tx.penelitian.update({
        where: { penelitian_id: targetId },
        data: {
          status: 1,
          point: effectivePoint,
          catatan_verifikasi: catatan ?? 'Disetujui',
          verified_by_id: user.user_id,
          verified_at: now,
        },
        include: penelitianInclude,
      });

      return { updated, point_awarded: effectivePoint, recipients };
    });

    return sendSuccess(res, 'Penelitian berhasil disetujui (Approved) dan poin telah didistribusikan.', result);
  }

  if (key === 'publikasi-karya') {
    const item = await prisma.publikasiKarya.findFirst({
      where: { publikasi_id: targetId, is_deleted: false },
      include: { penulis: true, kategori: true },
    });
    if (!item) throw NotFoundError('Data publikasi karya tidak ditemukan.');

    assertNoConflictOfInterest(
      user,
      item.user_id,
      item.penulis.map((p) => p.user_id)
    );

    if (item.status === 1) {
      throw BadRequestError(
        'Publikasi karya ini sudah berstatus Diterima (Approved). Poin tidak dapat didistribusikan ganda.'
      );
    }

    const pointToAward = item.kategori.point;
    const internalIds = [item.user_id, ...item.penulis.map((p) => p.user_id)];

    const result = await prisma.$transaction(async (tx) => {
      const recipients = await distributePointsTx(tx, internalIds, pointToAward);

      await tx.reviewLog.create({
        data: {
          modul: enumVal,
          publikasi_id: targetId,
          reviewer_id: user.user_id,
          role_saat_aksi: roleSaatAksi,
          keputusan: KeputusanReview.APPROVE,
          skor: skor ?? null,
          catatan: catatan ?? 'Pengajuan publikasi karya disetujui.',
        },
      });

      const updated = await tx.publikasiKarya.update({
        where: { publikasi_id: targetId },
        data: {
          status: 1,
          catatan_verifikasi: catatan ?? 'Disetujui',
          verified_by_id: user.user_id,
          verified_at: now,
        },
        include: publikasiInclude,
      });

      return { updated, point_awarded: pointToAward, recipients };
    });

    return sendSuccess(
      res,
      'Publikasi karya berhasil disetujui (Approved) dan poin telah didistribusikan.',
      result
    );
  }

  const item = await prisma.hki.findFirst({
    where: { hki_id: targetId, is_deleted: false },
    include: { penulis: true, kategori: true },
  });
  if (!item) throw NotFoundError('Data HKI tidak ditemukan.');

  assertNoConflictOfInterest(
    user,
    item.user_id,
    item.penulis.map((p) => p.user_id)
  );

  if (item.status === 1) {
    throw BadRequestError(
      'Data HKI ini sudah berstatus Diterima (Approved). Poin tidak dapat didistribusikan ganda.'
    );
  }

  const pointToAward = item.kategori.point;
  const internalIds = [item.user_id, ...item.penulis.map((p) => p.user_id)];

  const result = await prisma.$transaction(async (tx) => {
    const recipients = await distributePointsTx(tx, internalIds, pointToAward);

    await tx.reviewLog.create({
      data: {
        modul: enumVal,
        hki_id: targetId,
        reviewer_id: user.user_id,
        role_saat_aksi: roleSaatAksi,
        keputusan: KeputusanReview.APPROVE,
        skor: skor ?? null,
        catatan: catatan ?? 'Pengajuan HKI disetujui.',
      },
    });

    const updated = await tx.hki.update({
      where: { hki_id: targetId },
      data: {
        status: 1,
        catatan_verifikasi: catatan ?? 'Disetujui',
        verified_by_id: user.user_id,
        verified_at: now,
      },
      include: hkiInclude,
    });

    return { updated, point_awarded: pointToAward, recipients };
  });

  return sendSuccess(res, 'Data HKI berhasil disetujui (Approved) dan poin telah didistribusikan.', result);
}

// ============================================================================
// 4. REJECT PENGAJUAN (STATUS = 2 + TARIK POIN ATOMIK BILA SEBELUMNYA APPROVED)
// ============================================================================

/**
 * PATCH /api/review/:modul/:targetId/reject
 */
export async function rejectSubmission(req: Request, res: Response): Promise<Response> {
  const user = req.user!;
  const { modul, targetId } = req.params;
  const { key, enumVal } = parseModulParam(modul);
  const { catatan, skor } = rejectReviewSchema.parse(req.body);
  const roleSaatAksi = getRoleSaatAksi(user);
  const now = new Date();

  if (key === 'penelitian') {
    const item = await prisma.penelitian.findFirst({
      where: { penelitian_id: targetId, is_deleted: false },
      include: { anggota: true },
    });
    if (!item) throw NotFoundError('Data penelitian tidak ditemukan.');

    assertNoConflictOfInterest(
      user,
      item.user_id,
      item.anggota.map((a) => a.user_id)
    );

    const wasApproved = item.status === 1;
    const internalIds = [item.user_id, ...item.anggota.map((a) => a.user_id)];

    const result = await prisma.$transaction(async (tx) => {
      if (wasApproved && item.point > 0) {
        await withdrawPointsTx(tx, internalIds, item.point);
      }

      await tx.reviewLog.create({
        data: {
          modul: enumVal,
          penelitian_id: targetId,
          reviewer_id: user.user_id,
          role_saat_aksi: roleSaatAksi,
          keputusan: KeputusanReview.REJECT,
          skor: skor ?? null,
          catatan,
        },
      });

      const updated = await tx.penelitian.update({
        where: { penelitian_id: targetId },
        data: {
          status: 2,
          catatan_verifikasi: catatan,
          verified_by_id: user.user_id,
          verified_at: now,
        },
        include: penelitianInclude,
      });

      return {
        updated,
        points_withdrawn: wasApproved ? item.point : 0,
      };
    });

    return sendSuccess(res, 'Pengajuan penelitian telah ditolak (Rejected).', result);
  }

  if (key === 'publikasi-karya') {
    const item = await prisma.publikasiKarya.findFirst({
      where: { publikasi_id: targetId, is_deleted: false },
      include: { penulis: true, kategori: true },
    });
    if (!item) throw NotFoundError('Data publikasi karya tidak ditemukan.');

    assertNoConflictOfInterest(
      user,
      item.user_id,
      item.penulis.map((p) => p.user_id)
    );

    const wasApproved = item.status === 1;
    const internalIds = [item.user_id, ...item.penulis.map((p) => p.user_id)];

    const result = await prisma.$transaction(async (tx) => {
      if (wasApproved && item.kategori.point > 0) {
        await withdrawPointsTx(tx, internalIds, item.kategori.point);
      }

      await tx.reviewLog.create({
        data: {
          modul: enumVal,
          publikasi_id: targetId,
          reviewer_id: user.user_id,
          role_saat_aksi: roleSaatAksi,
          keputusan: KeputusanReview.REJECT,
          skor: skor ?? null,
          catatan,
        },
      });

      const updated = await tx.publikasiKarya.update({
        where: { publikasi_id: targetId },
        data: {
          status: 2,
          catatan_verifikasi: catatan,
          verified_by_id: user.user_id,
          verified_at: now,
        },
        include: publikasiInclude,
      });

      return {
        updated,
        points_withdrawn: wasApproved ? item.kategori.point : 0,
      };
    });

    return sendSuccess(res, 'Pengajuan publikasi karya telah ditolak (Rejected).', result);
  }

  const item = await prisma.hki.findFirst({
    where: { hki_id: targetId, is_deleted: false },
    include: { penulis: true, kategori: true },
  });
  if (!item) throw NotFoundError('Data HKI tidak ditemukan.');

  assertNoConflictOfInterest(
    user,
    item.user_id,
    item.penulis.map((p) => p.user_id)
  );

  const wasApproved = item.status === 1;
  const internalIds = [item.user_id, ...item.penulis.map((p) => p.user_id)];

  const result = await prisma.$transaction(async (tx) => {
    if (wasApproved && item.kategori.point > 0) {
      await withdrawPointsTx(tx, internalIds, item.kategori.point);
    }

    await tx.reviewLog.create({
      data: {
        modul: enumVal,
        hki_id: targetId,
        reviewer_id: user.user_id,
        role_saat_aksi: roleSaatAksi,
        keputusan: KeputusanReview.REJECT,
        skor: skor ?? null,
        catatan,
      },
    });

    const updated = await tx.hki.update({
      where: { hki_id: targetId },
      data: {
        status: 2,
        catatan_verifikasi: catatan,
        verified_by_id: user.user_id,
        verified_at: now,
      },
      include: hkiInclude,
    });

    return {
      updated,
      points_withdrawn: wasApproved ? item.kategori.point : 0,
    };
  });

  return sendSuccess(res, 'Pengajuan HKI telah ditolak (Rejected).', result);
}
