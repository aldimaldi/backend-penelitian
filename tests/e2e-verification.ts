import assert from 'assert';
import fs from 'fs-extra';
import jwt from 'jsonwebtoken';
import path from 'path';
import request from 'supertest';
import app from '../src/app';
import { env } from '../src/config/env';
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
    const dummyPdfBuffer = Buffer.from('%PDF-1.4 Dummy File Content');

    // 1. Health check
    const healthRes = await request(app).get('/api/health');
    assert.strictEqual(healthRes.status, 200);
    console.log('✅ [01] Health check /api/health berjalan normal (200)');

    // 2. Login 7 Akun Demo lintas 5 Role
    const admin = await loginAs('admin@kampus.ac.id');
    const lppm = await loginAs('lppm@kampus.ac.id');
    const reviewer = await loginAs('reviewer.eksternal@mitra.or.id');
    const dosen1 = await loginAs('dosen1@kampus.ac.id');
    const dosen2 = await loginAs('dosen2@kampus.ac.id');
    let mhs1 = await loginAs('mhs1@kampus.ac.id');
    const mhs2 = await loginAs('mhs2@kampus.ac.id');
    console.log('✅ [02] Login seluruh 7 akun demo (5 role murni) berhasil & menghasilkan JWT sesi aktif');

    // 3. Verifikasi Master Fakultas, Prodi, & Relasi di Profil User
    const fakRes = await request(app)
      .get('/api/master/fakultas')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(fakRes.status, 200);
    assert(fakRes.body.data.length >= 3);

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

    const meDosen1 = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(meDosen1.status, 200);
    assert(meDosen1.body.data.profile.prodi?.nama_prodi);
    assert(meDosen1.body.data.profile.prodi?.fakultas?.nama_fakultas);
    console.log('✅ [03] Master Fakultas & Prodi dinamis beserta relasi profil user lulus');

    // 4. Admin membuat akun Reviewer baru & Dosen baru + Proteksi 403 Dosen di Review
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

    const dosenTryReview = await request(app)
      .get('/api/review/penelitian')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(dosenTryReview.status, 403);
    console.log('✅ [04] Pembuatan Reviewer via tambah user baru & proteksi 403 Dosen di Review lulus');

    // 5. Master Kategori Capaian (PUBLIKASI & HKI)
    const capPubList = await request(app)
      .get('/api/master/kategori-capaian?modul=PUBLIKASI')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(capPubList.status, 200);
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

    // UJI BUG 1: Tambah dokumen penelitian TANPA file (hanya tautan_dok) -> WAJIB 400 Bad Request
    const addPenDocWithoutFile = await request(app)
      .post('/api/penelitian/addDokumenPenelitian')
      .set('Authorization', `Bearer ${dosen1.token}`)
      .field('penelitian_id', penelitianId)
      .field('nama_dok', 'Laporan Kemajuan Tanpa File')
      .field('tautan_dok', 'https://repo.kampus.ac.id/tanpa-file.pdf');
    assert.strictEqual(
      addPenDocWithoutFile.status,
      400,
      'Tambah dokumen penelitian tanpa file wajib ditolak 400'
    );
    console.log('✅ [07] Penelitian dibuat & proteksi wajib unggah file pada tambah dokumen lulus');

    // 8. Mahasiswa 1 Read-Only pada Penelitian (is_owner = false)
    const mhsGetPenelitian = await request(app)
      .get('/api/penelitian/getDataPenelitian')
      .set('Authorization', `Bearer ${mhs1.token}`);
    assert.strictEqual(mhsGetPenelitian.status, 200);
    const foundPen = mhsGetPenelitian.body.data.find(
      (p: any) => p.penelitian_id === penelitianId
    );
    assert.strictEqual(foundPen.is_owner, false);
    console.log('✅ [08] Hak akses Read-Only Mahasiswa pada Penelitian lulus');

    // 9. Publikasi Karya + Proteksi Wajib File
    const wrongModulCapaianRes = await request(app)
      .post('/api/publikasi-karya/addPublikasi')
      .set('Authorization', `Bearer ${dosen1.token}`)
      .field('kategori_id', sinta1Id)
      .field('kategori_capaian_id', capaianHkiOnlyId)
      .field('judul_artikel', 'Uji Salah Modul Capaian')
      .field('nama_jurnal', 'Jurnal Uji')
      .field('dokumen', JSON.stringify([{ nama_dok: 'File', fileKey: 'dokumen_file_0' }]))
      .attach('dokumen_file_0', dummyPdfBuffer, 'wrong.pdf');
    assert.strictEqual(wrongModulCapaianRes.status, 400);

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
    const publikasiId = createPubRes.body.data.publikasi_id;
    trackUpload(createPubRes.body.data.dokumen[0]?.file);

    // UJI BUG 1 pada Publikasi: Tambah dokumen tanpa file -> WAJIB 400
    const addPubDocWithoutFile = await request(app)
      .post('/api/publikasi-karya/addDokumen')
      .set('Authorization', `Bearer ${dosen1.token}`)
      .field('publikasi_id', publikasiId)
      .field('nama_dok', 'LoA Tanpa File')
      .field('tautan_dok', 'https://repo.kampus.ac.id/loa.pdf');
    assert.strictEqual(addPubDocWithoutFile.status, 400);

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
    console.log('✅ [09] Publikasi Karya + Corresponding Author + proteksi wajib file lulus');

    // 10. HKI Standar SISTER + Proteksi Wajib File
    const createHkiWithoutFile = await request(app)
      .post('/api/hki/addHki')
      .set('Authorization', `Bearer ${mhs1.token}`)
      .field('jenis_hki', 'Paten Sederhana')
      .field('judul_hki', 'Coba Buat HKI Tanpa File')
      .field(
        'dokumen',
        JSON.stringify([
          {
            nama_dok: 'Sertifikat Tanpa File',
            tautan_dok: 'https://pdki.dgip.go.id/IDS000099123.pdf',
          },
        ])
      );
    assert.strictEqual(
      createHkiWithoutFile.status,
      400,
      'Tambah HKI tanpa unggah file wajib ditolak 400'
    );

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
            fileKey: 'dokumen_file_0',
          },
        ])
      )
      .attach('dokumen_file_0', dummyPdfBuffer, 'sertifikat-hki.pdf');

    assert.strictEqual(createHkiRes.status, 201);
    assert.strictEqual(createHkiRes.body.data.kategori.nama_kategori, 'NASIONAL');
    const hkiId = createHkiRes.body.data.hki_id;
    trackUpload(createHkiRes.body.data.dokumen[0]?.file);

    // UJI BUG 1 pada HKI: Tambah dokumen tanpa file -> WAJIB 400
    const addHkiDocWithoutFile = await request(app)
      .post('/api/hki/addDokumen')
      .set('Authorization', `Bearer ${mhs1.token}`)
      .field('hki_id', hkiId)
      .field('nama_dok', 'Deskripsi Tanpa File')
      .field('tautan_dok', 'https://repo.kampus.ac.id/klaim.pdf');
    assert.strictEqual(
      addHkiDocWithoutFile.status,
      400,
      'Tambah dokumen HKI tanpa file wajib ditolak 400'
    );
    console.log('✅ [10] HKI SISTER + auto-mapping NASIONAL + proteksi wajib unggah file lulus');

    // 11. UJI BUG 2: Sesi Login Mahasiswa berakhir/belum login -> TIDAK BOLEH bisa edit HKI yang di-reject!
    const rejectHkiRes = await request(app)
      .patch(`/api/review/hki/${hkiId}/reject`)
      .set('Authorization', `Bearer ${reviewer.token}`)
      .send({ skor: 60, catatan: 'Lengkapi tautan sertifikat resmi DJKI.' });
    assert.strictEqual(rejectHkiRes.status, 200);

    // Simulasi token lama (seperti token kemarin di Postman tanpa sesi aktif di server)
    const staleOldToken = jwt.sign(
      { user_id: mhs1.user_id, email: 'mhs1@kampus.ac.id', role: 'Mahasiswa' },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );
    const editWithStaleToken = await request(app)
      .patch(`/api/hki/editHki/${hkiId}`)
      .set('Authorization', `Bearer ${staleOldToken}`)
      .send({ keterangan: 'Coba edit pakai token sesi lama tanpa login' });
    assert.strictEqual(
      editWithStaleToken.status,
      401,
      'Token lama tanpa sesi login aktif wajib ditolak 401 Unauthorized'
    );

    // Mahasiswa 1 Logout -> sesi berakhir -> coba edit HKI yang di-reject -> WAJIB 401 Unauthorized
    const logoutMhsRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${mhs1.token}`);
    assert.strictEqual(logoutMhsRes.status, 200);

    const editAfterLogout = await request(app)
      .patch(`/api/hki/editHki/${hkiId}`)
      .set('Authorization', `Bearer ${mhs1.token}`)
      .send({ keterangan: 'Coba edit padahal belum login lagi' });
    assert.strictEqual(
      editAfterLogout.status,
      401,
      'Mahasiswa yang sudah logout / belum login wajib ditolak 401 saat edit HKI'
    );

    // Login kembali sebagai Mahasiswa 1 -> baru diizinkan memperbaiki HKI yang di-reject
    mhs1 = await loginAs('mhs1@kampus.ac.id');
    const reviseHkiRes = await request(app)
      .patch(`/api/hki/editHki/${hkiId}`)
      .set('Authorization', `Bearer ${mhs1.token}`)
      .send({ keterangan: 'Sudah diperbaiki setelah login resmi sebagai Mahasiswa 1.' });
    assert.strictEqual(reviseHkiRes.status, 200);
    assert.strictEqual(reviseHkiRes.body.data.status, 0);
    console.log('✅ [11] Proteksi sesi aktif & logout (tolak 401 sebelum login Mahasiswa) lulus');

    // 12. Distribusi Poin Atomik, Penarikan Poin Atomik & Dashboard
    const dashBefore = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${dosen1.token}`);
    const initialDosen1Points: number = dashBefore.body.data.point_penelitian;

    await request(app)
      .post(`/api/review/penelitian/${penelitianId}/comment`)
      .set('Authorization', `Bearer ${reviewer.token}`)
      .send({ skor: 89, catatan: 'Metodologi riset sangat relevan.' });

    const approvePenRes = await request(app)
      .patch(`/api/review/penelitian/${penelitianId}/approve`)
      .set('Authorization', `Bearer ${lppm.token}`)
      .send({ skor: 94, catatan: 'Disetujui oleh LPPM.' });
    assert.strictEqual(approvePenRes.status, 200);

    const approvePubRes = await request(app)
      .patch(`/api/review/publikasi-karya/${publikasiId}/approve`)
      .set('Authorization', `Bearer ${reviewer.token}`)
      .send({ skor: 96, catatan: 'Publikasi SINTA 1 valid.' });
    assert.strictEqual(approvePubRes.status, 200);

    const approveHkiRes = await request(app)
      .patch(`/api/review/hki/${hkiId}/approve`)
      .set('Authorization', `Bearer ${lppm.token}`)
      .send({ skor: 91, catatan: 'Perbaikan HKI diterima.' });
    assert.strictEqual(approveHkiRes.status, 200);

    const dashAfterApprove = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(dashAfterApprove.body.data.point_penelitian, initialDosen1Points + 2500);

    const revokeHkiRes = await request(app)
      .patch(`/api/review/hki/${hkiId}/reject`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ catatan: 'Audit ulang nomor registrasi.' });
    assert.strictEqual(revokeHkiRes.status, 200);

    const dashAfterWithdraw = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${dosen1.token}`);
    assert.strictEqual(dashAfterWithdraw.body.data.point_penelitian, initialDosen1Points + 2000);
    console.log('✅ [12] Distribusi poin atomik, penarikan poin atomik & Dashboard multi-role lulus');

    console.log('======================================================================');
    console.log('🎉 SELURUH 12 SKENARIO END-TO-END (TERMASUK FIX 2 BUG) LULUS 100%!');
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
