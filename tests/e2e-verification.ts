import assert from 'assert';
import fs from 'fs-extra';
import path from 'path';
import request from 'supertest';
import app from '../src/app';
import { prisma, setPrismaClient } from '../src/config/prisma';
import { runSeed } from '../prisma/seed';
import { createInMemoryPrismaClient } from './in-memory-prisma';

const createdUploadedPaths: string[] = [];

function trackUpload(storedPath?: string | null) {
  if (storedPath) {
    const rel = storedPath.replace(/^\/+/, '');
    createdUploadedPaths.push(path.resolve(process.cwd(), rel));
  }
}

async function prepareDatabase() {
  const useRealDb = process.env.TEST_REAL_DB === 'true';
  if (useRealDb) {
    await prisma.$queryRaw`SELECT 1`;
    console.log('🗄️  Menggunakan koneksi PostgreSQL aktif dari .env (TEST_REAL_DB=true)');
  } else {
    console.log(
      '⚡ Menjalankan E2E pada In-Memory Relational Prisma Adapter agar database utama tetap bersih'
    );
    const memClient = createInMemoryPrismaClient();
    setPrismaClient(memClient);
  }

  await runSeed(prisma, { syncPostmanEnv: false });
}

async function loginAs(email: string): Promise<{ token: string; user_id: string }> {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'Password123!' });
  assert.strictEqual(res.status, 200, `Login gagal untuk ${email}: ${res.text}`);
  assert.strictEqual(res.body.success, true);
  return {
    token: res.body.data.token,
    user_id: res.body.data.user.user_id,
  };
}

async function runE2E() {
  console.log('======================================================================');
  console.log('🧪 MEMULAI VERIFIKASI END-TO-END (FAKULTAS/PRODI, CAPAIAN, 5 ROLE)');
  console.log('======================================================================');

  await prepareDatabase();

  try {
    // 1. Health check
    const healthRes = await request(app).get('/api/health');
    assert.strictEqual(healthRes.status, 200);
    console.log('✅ [01] Health check /api/health berjalan normal (200)');

    // 2. Login 7 Akun Demo lintas 5 Role (Admin, LPPM, Reviewer, Dosen, Mahasiswa)
    const admin = await loginAs('admin@kampus.ac.id');
    const lppm = await loginAs('lppm@kampus.ac.id');
    const reviewer = await loginAs('reviewer.eksternal@mitra.or.id');
    const dosen1 = await loginAs('dosen1@kampus.ac.id');
    const dosen2 = await loginAs('dosen2@kampus.ac.id');
    const mhs1 = await loginAs('mhs1@kampus.ac.id');
    const mhs2 = await loginAs('mhs2@kampus.ac.id');
    console.log('✅ [02] Login seluruh 7 akun demo (5 role murni) berhasil & menghasilkan JWT');

    // 3. Verifikasi Master Fakultas, Prodi, & Relasi di Profil User
    const fakRes = await request(app)
      .get('/api/master/fakultas')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(fakRes.status, 200);
    assert(fakRes.body.data.length >= 3, 'Master fakultas terisi dari seed');

    const newFakRes = await request(app)
      .post('/api/master/fakultas')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ kode_fakultas: 'FK', nama_fakultas: 'Fakultas Kedokteran' });
    assert.strictEqual(newFakRes.status, 201);
    const createdFakId = newFakRes.body.data.fakultas_id;

    const newProdiRes = await request(app)
      .post('/api/master/prodi')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        fakultas_id: createdFakId,
        kode_prodi: 'PD-S1',
        nama_prodi: 'Pendidikan Dokter',
        jenjang: 'S1',
      });
    assert.strictEqual(newProdiRes.status, 201);
    const createdProdiId = newProdiRes.body.data.prodi_id;

    // Cek profil Dosen 1 memiliki objek prodi beserta fakultas
    const meDosen1 = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(meDosen1.status, 200);
    assert(meDosen1.body.data.profile.prodi?.nama_prodi);
    assert(meDosen1.body.data.profile.prodi?.fakultas?.nama_fakultas);
    assert.strictEqual(meDosen1.body.data.can_review, false);
    console.log('✅ [03] Master Fakultas & Prodi dinamis beserta relasi profil user lulus');

    // 4. Admin membuat akun Reviewer baru (karena Reviewer murni berbasis Role user baru) & Dosen baru dengan prodi_id
    const newReviewerUser = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        email: 'reviewer.baru@mitra.or.id',
        password: 'Password123!',
        role: 'Reviewer',
        nama_lengkap: 'Prof. Dr. Bambang Sudibyo',
        instansi: 'Universitas Gadjah Mada',
      });
    assert.strictEqual(newReviewerUser.status, 201);
    assert.strictEqual(newReviewerUser.body.data.role, 'Reviewer');

    const newDosenUser = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        email: 'dosen.kedokteran@kampus.ac.id',
        password: 'Password123!',
        role: 'Dosen',
        nidn: '0099887766',
        prodi_id: createdProdiId,
        nama_lengkap: 'dr. Citra Lestari, M.Kes.',
      });
    assert.strictEqual(newDosenUser.status, 201);
    assert.strictEqual(newDosenUser.body.data.profile.prodi.nama_prodi, 'Pendidikan Dokter');
    assert.strictEqual(
      newDosenUser.body.data.profile.prodi.fakultas.nama_fakultas,
      'Fakultas Kedokteran'
    );

    // NEGATIF: Dosen tidak boleh mengakses endpoint Review (/api/review/*) -> 403
    const dosenTryReview = await request(app)
      .get('/api/review/penelitian')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(dosenTryReview.status, 403);
    console.log('✅ [04] Pembuatan Reviewer via tambah user baru & proteksi 403 Dosen di Review lulus');

    // 5. Verifikasi Master Kategori Capaian (PUBLIKASI & HKI)
    const capPubList = await request(app)
      .get('/api/master/kategori-capaian?modul=PUBLIKASI')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(capPubList.status, 200);
    assert(capPubList.body.data.length >= 4);
    const capaianPubId: string = capPubList.body.data.find(
      (c: any) => c.modul === 'PUBLIKASI'
    ).capaian_id;

    const capHkiList = await request(app)
      .get('/api/master/kategori-capaian?modul=HKI')
      .set('Authorization', `Bearer ${mhs1.token}`);
    assert.strictEqual(capHkiList.status, 200);
    const capaianHkiOnlyId: string = capHkiList.body.data.find(
      (c: any) => c.modul === 'HKI'
    ).capaian_id;
    console.log('✅ [05] Master Kategori Capaian dinamis (filter modul PUBLIKASI & HKI) lulus');

    // 6. NEGATIF: Mahasiswa coba tambah Penelitian -> WAJIB 403 Forbidden
    const mhsCreatePenelitian = await request(app)
      .post('/api/penelitian/addPenelitian')
      .set('Authorization', `Bearer ${mhs1.token}`)
      .send({
        judul_kegiatan: 'Coba Buat Penelitian oleh Mahasiswa',
        lokasi_kegiatan: 'Kampus',
        tahun_usulan: 2026,
        lama_kegiatan: '1 Tahun',
      });
    assert.strictEqual(mhsCreatePenelitian.status, 403);
    console.log('✅ [06] Proteksi Mahasiswa coba tambah Penelitian -> 403 Forbidden lulus');

    // Ambil ID master dinamis (UUID acak) melalui API
    const kolabRes = await request(app)
      .get('/api/kolaborator-external')
      .set('Authorization', `Bearer ${dosen1.token}`);
    const ext1Id: string = kolabRes.body.data[0].ext_id;

    const katPubRes = await request(app)
      .get('/api/kategori/publikasi')
      .set('Authorization', `Bearer ${dosen1.token}`);
    const sinta1Id: string = katPubRes.body.data.find(
      (k: any) => k.kode === 'JRN-SINTA-1'
    ).id;

    // 7. Dosen 1 tambah Penelitian + Multi-Dokumen Upload Fisik
    const dummyPdfBuffer = Buffer.from('%PDF-1.4 Dummy Proposal File Content');
    const createPenelitianRes = await request(app)
      .post('/api/penelitian/addPenelitian')
      .set('Authorization', `Bearer ${dosen1.token}`)
      .field('kelompok_bidang_id', '1')
      .field('skim_id', '1')
      .field('judul_kegiatan', 'Sistem Cerdas Deteksi Intrusi Berbasis Federated Learning')
      .field('lokasi_kegiatan', 'Bandar Lampung')
      .field('tahun_usulan', '2026')
      .field('tahun_kegiatan', '2026')
      .field('tahun_pelaksanaan', '2026')
      .field('lama_kegiatan', '1 Tahun')
      .field('dana_dikti', '50000000')
      .field('point', '500')
      .field(
        'anggota',
        JSON.stringify([
          { user_id: dosen1.user_id, peran: 'ketua' },
          { user_id: dosen2.user_id, peran: 'anggota' },
          { user_id: mhs1.user_id, peran: 'anggota' },
          { ext_id: ext1Id, peran: 'anggota' },
        ])
      )
      .field(
        'dokumen',
        JSON.stringify([
          {
            nama_dok: 'Proposal Penelitian Utama',
            jenis_dokumen_id: 1,
            keterangan: 'Dokumen proposal PDF',
            fileKey: 'dokumen_file_0',
          },
        ])
      )
      .attach('dokumen_file_0', dummyPdfBuffer, 'proposal-penelitian.pdf');

    assert.strictEqual(createPenelitianRes.status, 201);
    const penelitianId = createPenelitianRes.body.data.penelitian_id;
    trackUpload(createPenelitianRes.body.data.dokumen[0]?.file);
    console.log('✅ [07] Dosen 1 berhasil membuat Penelitian multi-anggota + upload berkas fisik (201)');

    // 8. Mahasiswa 1 Read-Only pada Penelitian (is_owner = false)
    const mhsGetPenelitian = await request(app)
      .get('/api/penelitian/getDataPenelitian')
      .set('Authorization', `Bearer ${mhs1.token}`);
    assert.strictEqual(mhsGetPenelitian.status, 200);
    const foundPen = mhsGetPenelitian.body.data.find(
      (p: any) => p.penelitian_id === penelitianId
    );
    assert(foundPen);
    assert.strictEqual(foundPen.is_owner, false);
    console.log('✅ [08] Hak akses Read-Only Mahasiswa pada Penelitian lulus');

    // 9. Publikasi Karya dengan Master `kategori_capaian_id` + Validasi Silang Modul
    const wrongModulCapaianRes = await request(app)
      .post('/api/publikasi-karya/addPublikasi')
      .set('Authorization', `Bearer ${dosen1.token}`)
      .send({
        kategori_id: sinta1Id,
        kategori_capaian_id: capaianHkiOnlyId,
        judul_artikel: 'Uji Salah Modul Capaian',
        nama_jurnal: 'Jurnal Uji',
        dokumen: [{ nama_dok: 'Link', tautan_dok: 'https://example.com/x.pdf' }],
      });
    assert.strictEqual(
      wrongModulCapaianRes.status,
      400,
      'Harus menolak kategori_capaian khusus HKI pada modul Publikasi'
    );

    const uniqueDoi = `10.1234/jurnal.test.${Date.now()}`;
    const createPubRes = await request(app)
      .post('/api/publikasi-karya/addPublikasi')
      .set('Authorization', `Bearer ${dosen1.token}`)
      .field('kategori_id', sinta1Id)
      .field('kategori_capaian_id', capaianPubId)
      .field('penelitian_id', penelitianId)
      .field('judul_artikel', 'Federated Intrusion Detection on Campus Networks')
      .field('nama_jurnal', 'Jurnal Nasional SINTA 1')
      .field('tgl_terbit', '2026-07-20')
      .field('doi', uniqueDoi)
      .field(
        'penulis',
        JSON.stringify([
          { user_id: dosen1.user_id, urutan: 1, peran: 'Penulis', correspond: false },
          { user_id: dosen2.user_id, urutan: 2, peran: 'Penulis', correspond: true },
          { user_id: mhs2.user_id, urutan: 3, peran: 'Penulis', correspond: false },
        ])
      )
      .field(
        'dokumen',
        JSON.stringify([
          {
            nama_dok: 'Naskah Artikel Terbit',
            keterangan_dok: 'Full paper',
            fileKey: 'dokumen_file_0',
          },
        ])
      )
      .attach('dokumen_file_0', dummyPdfBuffer, 'artikel-jurnal.pdf');

    assert.strictEqual(createPubRes.status, 201);
    assert.strictEqual(createPubRes.body.data.kategori_capaian.capaian_id, capaianPubId);
    const publikasiId = createPubRes.body.data.publikasi_id;
    trackUpload(createPubRes.body.data.dokumen[0]?.file);

    // Anggota biasa (Mhs 2) coba edit Publikasi -> 403; Corresponding Author (Dosen 2) -> 200
    const mhs2EditPub = await request(app)
      .patch(`/api/publikasi-karya/editPublikasi/${publikasiId}`)
      .set('Authorization', `Bearer ${mhs2.token}`)
      .send({ volume: '99' });
    assert.strictEqual(mhs2EditPub.status, 403);

    const dosen2EditPub = await request(app)
      .patch(`/api/publikasi-karya/editPublikasi/${publikasiId}`)
      .set('Authorization', `Bearer ${dosen2.token}`)
      .send({ volume: '12', nomor: '2' });
    assert.strictEqual(dosen2EditPub.status, 200);
    console.log('✅ [09] Publikasi Karya + relasi master kategori_capaian & Corresponding Author lulus');

    // 10. HKI Standar SISTER dengan Master `kategori_capaian_id` + Auto-mapping NASIONAL
    const createHkiRes = await request(app)
      .post('/api/hki/addHki')
      .set('Authorization', `Bearer ${mhs1.token}`)
      .field('penelitian_id', penelitianId)
      .field('kategori_capaian_id', capaianHkiOnlyId)
      .field('jenis_hki', 'Paten Sederhana')
      .field('judul_hki', 'Perangkat Sensor IoT Hemat Daya untuk Pertanian Presisi')
      .field('nomor_paten', 'IDS000099123')
      .field('pemberi_paten', 'DJKI')
      .field(
        'penulis',
        JSON.stringify([
          { user_id: mhs1.user_id, urutan: 1, peran: 'Penemu/Inventor', correspond: true },
          { user_id: dosen1.user_id, urutan: 2, peran: 'Penemu/Inventor', correspond: false },
          { user_id: mhs2.user_id, urutan: 3, peran: 'Penemu/Inventor', correspond: false },
        ])
      )
      .field(
        'dokumen',
        JSON.stringify([
          {
            nama_dok: 'Sertifikat Paten Sederhana',
            tautan_dok: 'https://pdki.dgip.go.id/IDS000099123.pdf',
          },
        ])
      );

    assert.strictEqual(createHkiRes.status, 201);
    assert.strictEqual(createHkiRes.body.data.kategori.nama_kategori, 'NASIONAL');
    assert.strictEqual(createHkiRes.body.data.kategori_capaian.capaian_id, capaianHkiOnlyId);
    const hkiId = createHkiRes.body.data.hki_id;
    console.log('✅ [10] HKI SISTER + relasi master kategori_capaian & auto-mapping NASIONAL lulus');

    // 11. Alur Review oleh Reviewer & LPPM, Distribusi Poin Atomik, Revisi 2->0, & Penarikan Poin
    const dashBefore = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${dosen1.token}`);
    const initialDosen1Points: number = dashBefore.body.data.point_penelitian;

    // Reviewer memberi komentar pada Penelitian
    const commentRes = await request(app)
      .post(`/api/review/penelitian/${penelitianId}/comment`)
      .set('Authorization', `Bearer ${reviewer.token}`)
      .send({ skor: 89, catatan: 'Metodologi riset sangat relevan.' });
    assert.strictEqual(commentRes.status, 201);

    // LPPM Approve Penelitian (+500)
    const approvePenRes = await request(app)
      .patch(`/api/review/penelitian/${penelitianId}/approve`)
      .set('Authorization', `Bearer ${lppm.token}`)
      .send({ skor: 94, catatan: 'Disetujui oleh LPPM.' });
    assert.strictEqual(approvePenRes.status, 200);

    // Reviewer Approve Publikasi (+1500)
    const approvePubRes = await request(app)
      .patch(`/api/review/publikasi-karya/${publikasiId}/approve`)
      .set('Authorization', `Bearer ${reviewer.token}`)
      .send({ skor: 96, catatan: 'Publikasi SINTA 1 valid.' });
    assert.strictEqual(approvePubRes.status, 200);

    // Reviewer Reject HKI Mahasiswa 1 (status = 2) -> Mahasiswa 1 revisi (status = 0) -> LPPM Approve (+500)
    const rejectHkiRes = await request(app)
      .patch(`/api/review/hki/${hkiId}/reject`)
      .set('Authorization', `Bearer ${reviewer.token}`)
      .send({ skor: 60, catatan: 'Lengkapi tautan sertifikat resmi DJKI.' });
    assert.strictEqual(rejectHkiRes.status, 200);

    const reviseHkiRes = await request(app)
      .patch(`/api/hki/editHki/${hkiId}`)
      .set('Authorization', `Bearer ${mhs1.token}`)
      .send({ keterangan: 'Sudah diperbaiki sesuai catatan reviewer.' });
    assert.strictEqual(reviseHkiRes.status, 200);
    assert.strictEqual(reviseHkiRes.body.data.status, 0);

    const approveHkiRes = await request(app)
      .patch(`/api/review/hki/${hkiId}/approve`)
      .set('Authorization', `Bearer ${lppm.token}`)
      .send({ skor: 91, catatan: 'Perbaikan HKI diterima.' });
    assert.strictEqual(approveHkiRes.status, 200);

    const dashAfterApprove = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(dashAfterApprove.body.data.point_penelitian, initialDosen1Points + 2500);

    // Tarik poin atomik ketika Admin membatalkan/reject HKI yang sudah Approved (-500)
    const revokeHkiRes = await request(app)
      .patch(`/api/review/hki/${hkiId}/reject`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ catatan: 'Audit ulang nomor registrasi.' });
    assert.strictEqual(revokeHkiRes.status, 200);
    assert.strictEqual(revokeHkiRes.body.data.points_withdrawn, 500);

    const dashAfterWithdraw = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(dashAfterWithdraw.body.data.point_penelitian, initialDosen1Points + 2000);
    console.log('✅ [11] Distribusi poin atomik, revisi 2->0, & penarikan poin atomik lulus');

    // 12. Dashboard Multi-Role
    const adminDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${admin.token}`);
    assert.strictEqual(adminDash.status, 200);
    assert(adminDash.body.data.statistik_admin.master_akademik.fakultas >= 4);
    console.log('✅ [12] Dashboard multi-role beserta statistik master akademik lulus');

    console.log('======================================================================');
    console.log('🎉 SELURUH 12 SKENARIO END-TO-END TERBARU LULUS 100% TANPA ERROR!');
    console.log('======================================================================');
  } finally {
    for (const filePath of createdUploadedPaths) {
      if (await fs.pathExists(filePath)) {
        await fs.remove(filePath);
      }
    }
    await prisma.$disconnect();
  }
}

runE2E().catch((err) => {
  console.error('❌ E2E Verification Gagal:', err);
  process.exit(1);
});
