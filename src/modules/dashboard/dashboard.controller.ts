import { Request, Response } from 'express';
import { prisma, Role } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';

async function getGlobalQueueSummary() {
  const [
    penPending,
    penApproved,
    penRejected,
    pubPending,
    pubApproved,
    pubRejected,
    hkiPending,
    hkiApproved,
    hkiRejected,
  ] = await Promise.all([
    prisma.penelitian.count({ where: { is_deleted: false, status: 0 } }),
    prisma.penelitian.count({ where: { is_deleted: false, status: 1 } }),
    prisma.penelitian.count({ where: { is_deleted: false, status: 2 } }),
    prisma.publikasiKarya.count({ where: { is_deleted: false, status: 0 } }),
    prisma.publikasiKarya.count({ where: { is_deleted: false, status: 1 } }),
    prisma.publikasiKarya.count({ where: { is_deleted: false, status: 2 } }),
    prisma.hki.count({ where: { is_deleted: false, status: 0 } }),
    prisma.hki.count({ where: { is_deleted: false, status: 1 } }),
    prisma.hki.count({ where: { is_deleted: false, status: 2 } }),
  ]);

  return {
    penelitian: {
      pending: penPending,
      approved: penApproved,
      rejected: penRejected,
      total: penPending + penApproved + penRejected,
    },
    publikasi_karya: {
      pending: pubPending,
      approved: pubApproved,
      rejected: pubRejected,
      total: pubPending + pubApproved + pubRejected,
    },
    hki: {
      pending: hkiPending,
      approved: hkiApproved,
      rejected: hkiRejected,
      total: hkiPending + hkiApproved + hkiRejected,
    },
    total_antrean_pending: penPending + pubPending + hkiPending,
    total_approved: penApproved + pubApproved + hkiApproved,
    total_rejected: penRejected + pubRejected + hkiRejected,
  };
}

/**
 * GET /api/dashboard
 * Menyesuaikan statistik ringkasan dengan role yang sedang login.
 */
export async function getDashboardSummary(req: Request, res: Response): Promise<Response> {
  const authUser = req.user!;

  const dbUser = await prisma.user.findUnique({
    where: { user_id: authUser.user_id },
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

  // 1. Dashboard Dosen / Mahasiswa
  if (authUser.role === Role.Dosen || authUser.role === Role.Mahasiswa) {
    const penWhere =
      authUser.role === Role.Mahasiswa
        ? { is_deleted: false, anggota: { some: { user_id: authUser.user_id } } }
        : {
            is_deleted: false,
            OR: [
              { user_id: authUser.user_id },
              { anggota: { some: { user_id: authUser.user_id } } },
            ],
          };

    const pubWhere = {
      is_deleted: false,
      OR: [
        { user_id: authUser.user_id },
        { penulis: { some: { user_id: authUser.user_id } } },
      ],
    };

    const hkiWhere = {
      is_deleted: false,
      OR: [
        { user_id: authUser.user_id },
        { penulis: { some: { user_id: authUser.user_id } } },
      ],
    };

    const [
      penProses,
      penDiterima,
      penDitolak,
      pubProses,
      pubDiterima,
      pubDitolak,
      hkiProses,
      hkiDiterima,
      hkiDitolak,
    ] = await Promise.all([
      prisma.penelitian.count({ where: { ...penWhere, status: 0 } }),
      prisma.penelitian.count({ where: { ...penWhere, status: 1 } }),
      prisma.penelitian.count({ where: { ...penWhere, status: 2 } }),
      prisma.publikasiKarya.count({ where: { ...pubWhere, status: 0 } }),
      prisma.publikasiKarya.count({ where: { ...pubWhere, status: 1 } }),
      prisma.publikasiKarya.count({ where: { ...pubWhere, status: 2 } }),
      prisma.hki.count({ where: { ...hkiWhere, status: 0 } }),
      prisma.hki.count({ where: { ...hkiWhere, status: 1 } }),
      prisma.hki.count({ where: { ...hkiWhere, status: 2 } }),
    ]);

    return sendSuccess(res, 'Berhasil mengambil data dashboard pengguna.', {
      role: authUser.role,
      point_penelitian: dbUser?.profile?.point_penelitian ?? 0,
      profile: dbUser?.profile ?? null,
      ringkasan_karya: {
        penelitian: {
          proses: penProses,
          diterima: penDiterima,
          ditolak: penDitolak,
          total: penProses + penDiterima + penDitolak,
          akses: authUser.role === Role.Mahasiswa ? 'READ_ONLY' : 'FULL_UCL',
        },
        publikasi_karya: {
          proses: pubProses,
          diterima: pubDiterima,
          ditolak: pubDitolak,
          total: pubProses + pubDiterima + pubDitolak,
        },
        hki: {
          proses: hkiProses,
          diterima: hkiDiterima,
          ditolak: hkiDitolak,
          total: hkiProses + hkiDiterima + hkiDitolak,
        },
      },
    });
  }

  // 2. Dashboard LPPM, Reviewer, & Admin
  const [queueSummary, recentReviews] = await Promise.all([
    getGlobalQueueSummary(),
    prisma.reviewLog.findMany({
      take: 10,
      orderBy: { created_at: 'desc' },
      include: {
        reviewer: {
          select: {
            user_id: true,
            email: true,
            role: true,
            profile: { select: { nama_lengkap: true, instansi: true } },
          },
        },
        penelitian: { select: { penelitian_id: true, judul_kegiatan: true, status: true } },
        publikasi: { select: { publikasi_id: true, judul_artikel: true, status: true } },
        hki: { select: { hki_id: true, judul_hki: true, status: true } },
      },
    }),
  ]);

  let adminStats: Record<string, unknown> | undefined;
  if (authUser.role === Role.Admin) {
    const [
      totalDosen,
      totalMahasiswa,
      totalReviewer,
      totalLppm,
      totalFakultas,
      totalProdi,
      totalCapaian,
    ] = await Promise.all([
      prisma.user.count({ where: { role: Role.Dosen, deleted_at: null } }),
      prisma.user.count({ where: { role: Role.Mahasiswa, deleted_at: null } }),
      prisma.user.count({ where: { role: Role.Reviewer, deleted_at: null } }),
      prisma.user.count({ where: { role: Role.LPPM, deleted_at: null } }),
      prisma.fakultas.count(),
      prisma.prodi.count(),
      prisma.kategoriCapaian.count({ where: { is_active: true } }),
    ]);

    adminStats = {
      pengguna: {
        dosen: totalDosen,
        mahasiswa: totalMahasiswa,
        reviewer: totalReviewer,
        lppm: totalLppm,
      },
      master_akademik: {
        fakultas: totalFakultas,
        prodi: totalProdi,
        kategori_capaian: totalCapaian,
      },
    };
  }

  return sendSuccess(res, 'Berhasil mengambil statistik dashboard review & supervisi.', {
    role: authUser.role,
    profile: dbUser?.profile ?? null,
    statistik_antrean: queueSummary,
    riwayat_review_terbaru: recentReviews,
    ...(adminStats ? { statistik_admin: adminStats } : {}),
  });
}
