import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { PrismaClient, Role, JenisKelamin, ModulCapaian } from '../generated/prisma';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const LEGACY_DUMMY_UUID_REGEX = /^(11111111|22222222|33333333|44444444)-/i;

function generateRandomUuid(): string {
  for (let attempt = 0; attempt < 10; attempt++) {
    const id = crypto.randomUUID();
    const hexOnly = id.replace(/-/g, '');
    const letterCount = (hexOnly.match(/[a-f]/gi) || []).length;
    if (letterCount >= 10) {
      return id;
    }
  }
  return crypto.randomUUID();
}

export async function runSeed(
  client: PrismaClient = prisma,
  options: { syncPostmanEnv?: boolean } = {}
) {
  console.log('🌱 Memulai proses seeding database Sistem Pencatatan Penelitian, Publikasi & HKI...');

  const hashedPassword = await bcrypt.hash('Password123!', 10);

  // 0. Bersihkan akun legacy `dosen.reviewer@kampus.ac.id` apabila belum memiliki riwayat karya
  const legacyDosenReviewer = await client.user.findUnique({
    where: { email: 'dosen.reviewer@kampus.ac.id' },
  });
  if (legacyDosenReviewer) {
    const [penCount, pubCount, hkiCount] = await Promise.all([
      client.penelitian.count({ where: { user_id: legacyDosenReviewer.user_id } }),
      client.publikasiKarya.count({ where: { user_id: legacyDosenReviewer.user_id } }),
      client.hki.count({ where: { user_id: legacyDosenReviewer.user_id } }),
    ]);
    if (penCount === 0 && pubCount === 0 && hkiCount === 0) {
      await client.user.delete({ where: { user_id: legacyDosenReviewer.user_id } });
    }
  }

  // 1. Seed Master Fakultas & Program Studi
  const fakultasSeed = [
    {
      kode_fakultas: 'FTI',
      nama_fakultas: 'Fakultas Teknologi dan Ilmu Komputer',
      prodi: [
        { kode_prodi: 'IF-S1', nama_prodi: 'Teknik Informatika', jenjang: 'S1' },
        { kode_prodi: 'SI-S1', nama_prodi: 'Sistem Informasi', jenjang: 'S1' },
        { kode_prodi: 'TK-S1', nama_prodi: 'Teknik Komputer', jenjang: 'S1' },
        { kode_prodi: 'MTI-S2', nama_prodi: 'Magister Teknik Informatika', jenjang: 'S2' },
      ],
    },
    {
      kode_fakultas: 'FT',
      nama_fakultas: 'Fakultas Teknik',
      prodi: [
        { kode_prodi: 'TS-S1', nama_prodi: 'Teknik Sipil', jenjang: 'S1' },
        { kode_prodi: 'TE-S1', nama_prodi: 'Teknik Elektro', jenjang: 'S1' },
        { kode_prodi: 'TM-S1', nama_prodi: 'Teknik Mesin', jenjang: 'S1' },
      ],
    },
    {
      kode_fakultas: 'FEB',
      nama_fakultas: 'Fakultas Ekonomi dan Bisnis',
      prodi: [
        { kode_prodi: 'MN-S1', nama_prodi: 'Manajemen', jenjang: 'S1' },
        { kode_prodi: 'AK-S1', nama_prodi: 'Akuntansi', jenjang: 'S1' },
      ],
    },
  ];

  const seededFakultasByKode: Record<string, string> = {};
  const seededProdiByKode: Record<string, string> = {};

  for (const fak of fakultasSeed) {
    const fakRow = await client.fakultas.upsert({
      where: { kode_fakultas: fak.kode_fakultas },
      update: { nama_fakultas: fak.nama_fakultas },
      create: {
        fakultas_id: generateRandomUuid(),
        kode_fakultas: fak.kode_fakultas,
        nama_fakultas: fak.nama_fakultas,
      },
    });
    seededFakultasByKode[fak.kode_fakultas] = fakRow.fakultas_id;

    for (const pr of fak.prodi) {
      const prodiRow = await client.prodi.upsert({
        where: { kode_prodi: pr.kode_prodi },
        update: {
          fakultas_id: fakRow.fakultas_id,
          nama_prodi: pr.nama_prodi,
          jenjang: pr.jenjang,
        },
        create: {
          prodi_id: generateRandomUuid(),
          fakultas_id: fakRow.fakultas_id,
          kode_prodi: pr.kode_prodi,
          nama_prodi: pr.nama_prodi,
          jenjang: pr.jenjang,
        },
      });
      seededProdiByKode[pr.kode_prodi] = prodiRow.prodi_id;
    }
  }

  // 2. Seed 7 Akun Demo Siap Tes di Postman (Reviewer murni berdasarkan Role)
  const demoUsers = [
    {
      key: 'admin',
      email: 'admin@kampus.ac.id',
      role: Role.Admin,
      nidn: null,
      npm: null,
      profile: {
        prodi_id: null,
        nama_lengkap: 'Administrator Sistem',
        jenkel: JenisKelamin.Laki_laki,
        nip: '198501012010011001',
        no_hp: '081200000001',
        instansi: 'Universitas Nusantara',
        jabatan_fungsional: 'Administrator TI',
      },
    },
    {
      key: 'lppm',
      email: 'lppm@kampus.ac.id',
      role: Role.LPPM,
      nidn: null,
      npm: null,
      profile: {
        prodi_id: null,
        nama_lengkap: 'Kepala Unit LPPM Kampus',
        jenkel: JenisKelamin.Perempuan,
        nip: '198203152008012002',
        no_hp: '081200000002',
        instansi: 'LPPM Universitas Nusantara',
        jabatan_fungsional: 'Koordinator Verifikasi LPPM',
      },
    },
    {
      key: 'reviewerExt',
      email: 'reviewer.eksternal@mitra.or.id',
      role: Role.Reviewer,
      nidn: null,
      npm: null,
      profile: {
        prodi_id: null,
        nama_lengkap: 'Dr. Ir. Budi Santoso, M.Sc.',
        jenkel: JenisKelamin.Laki_laki,
        nik: '3174011005780001',
        no_hp: '081200000003',
        instansi: 'BRIN / Reviewer Independen',
        jabatan_fungsional: 'Peneliti Ahli Utama',
      },
    },
    {
      key: 'dosen1',
      email: 'dosen1@kampus.ac.id',
      role: Role.Dosen,
      nidn: '0011223301',
      npm: null,
      profile: {
        prodi_id: seededProdiByKode['IF-S1'],
        nama_lengkap: 'Dr. Andi Wijaya, S.Kom., M.Kom.',
        jenkel: JenisKelamin.Laki_laki,
        nip: '198706122014041001',
        no_hp: '081200000004',
        instansi: 'Universitas Nusantara',
        jabatan_fungsional: 'Lektor Kepala',
      },
    },
    {
      key: 'dosen2',
      email: 'dosen2@kampus.ac.id',
      role: Role.Dosen,
      nidn: '0011223302',
      npm: null,
      profile: {
        prodi_id: seededProdiByKode['SI-S1'],
        nama_lengkap: 'Siti Rahmawati, S.T., M.T.',
        jenkel: JenisKelamin.Perempuan,
        nip: '199009212018032001',
        no_hp: '081200000005',
        instansi: 'Universitas Nusantara',
        jabatan_fungsional: 'Lektor',
      },
    },
    {
      key: 'mhs1',
      email: 'mhs1@kampus.ac.id',
      role: Role.Mahasiswa,
      nidn: null,
      npm: '2215061001',
      profile: {
        prodi_id: seededProdiByKode['IF-S1'],
        nama_lengkap: 'Rizky Pratama',
        jenkel: JenisKelamin.Laki_laki,
        no_hp: '081200000007',
        instansi: 'Universitas Nusantara',
        jabatan_fungsional: null,
      },
    },
    {
      key: 'mhs2',
      email: 'mhs2@kampus.ac.id',
      role: Role.Mahasiswa,
      nidn: null,
      npm: '2215061002',
      profile: {
        prodi_id: seededProdiByKode['IF-S1'],
        nama_lengkap: 'Nadia Putri Maharani',
        jenkel: JenisKelamin.Perempuan,
        no_hp: '081200000008',
        instansi: 'Universitas Nusantara',
        jabatan_fungsional: null,
      },
    },
  ];

  const seededUserIds: Record<string, string> = {};

  for (const u of demoUsers) {
    let user = await client.user.upsert({
      where: { email: u.email },
      update: {
        password: hashedPassword,
        role: u.role,
        nidn: u.nidn,
        npm: u.npm,
        is_active: true,
        deleted_at: null,
      },
      create: {
        user_id: generateRandomUuid(),
        email: u.email,
        password: hashedPassword,
        role: u.role,
        nidn: u.nidn,
        npm: u.npm,
        is_active: true,
      },
    });

    if (LEGACY_DUMMY_UUID_REGEX.test(user.user_id)) {
      user = await client.user.update({
        where: { user_id: user.user_id },
        data: { user_id: generateRandomUuid() },
      });
    }

    seededUserIds[u.key] = user.user_id;

    const prof = await client.userProfile.upsert({
      where: { user_id: user.user_id },
      update: {
        prodi_id: u.profile.prodi_id,
        nama_lengkap: u.profile.nama_lengkap,
        jenkel: u.profile.jenkel,
        nik: u.profile.nik ?? null,
        nip: u.profile.nip ?? null,
        no_hp: u.profile.no_hp,
        instansi: u.profile.instansi,
        jabatan_fungsional: u.profile.jabatan_fungsional,
      },
      create: {
        dp_id: generateRandomUuid(),
        user_id: user.user_id,
        prodi_id: u.profile.prodi_id,
        nama_lengkap: u.profile.nama_lengkap,
        jenkel: u.profile.jenkel,
        nik: u.profile.nik ?? null,
        nip: u.profile.nip ?? null,
        no_hp: u.profile.no_hp,
        instansi: u.profile.instansi,
        jabatan_fungsional: u.profile.jabatan_fungsional,
        point_penelitian: 0,
      },
    });

    if (LEGACY_DUMMY_UUID_REGEX.test(prof.dp_id)) {
      await client.userProfile.update({
        where: { dp_id: prof.dp_id },
        data: { dp_id: generateRandomUuid() },
      });
    }
  }

  // 3. Seed Master Kelompok Bidang
  const kelompokBidangList = [
    { nama: 'Teknologi Informasi dan Komunikasi', is_iptek: true },
    { nama: 'Teknik dan Rekayasa', is_iptek: true },
    { nama: 'Kesehatan dan Obat-obatan', is_iptek: true },
    { nama: 'Energi Baru dan Terbarukan', is_iptek: true },
    { nama: 'Pangan dan Pertanian', is_iptek: true },
    { nama: 'Sosial Humaniora, Seni Budaya, dan Pendidikan', is_iptek: false },
    { nama: 'Ekonomi, Bisnis, dan Manajemen', is_iptek: false },
  ];

  for (const item of kelompokBidangList) {
    const existing = await client.kelompokBidang.findFirst({ where: { nama: item.nama } });
    if (existing) {
      await client.kelompokBidang.update({
        where: { id: existing.id },
        data: { is_iptek: item.is_iptek },
      });
    } else {
      await client.kelompokBidang.create({ data: item });
    }
  }

  // 4. Seed Master Skim Kegiatan
  const skimList = [
    { nama: 'Penelitian Dasar', keterangan: 'Skema penelitian dasar nasional/internal' },
    { nama: 'Penelitian Terapan', keterangan: 'Skema penelitian terapan berorientasi produk/solusi' },
    { nama: 'Penelitian Pengembangan', keterangan: 'Skema penelitian pengembangan hilirisasi' },
    { nama: 'Penelitian Dosen Pemula (PDP)', keterangan: 'Skema pembinaan kapasitas riset dosen pemula' },
    { nama: 'Penelitian Pascasarjana', keterangan: 'Skema penelitian kolaborasi tesis/disertasi' },
    { nama: 'Penelitian Kerjasama Antar Perguruan Tinggi (PKPT)', keterangan: 'Skema kemitraan riset antar kampus' },
    { nama: 'Penelitian Mandiri / Internal Perguruan Tinggi', keterangan: 'Skema pendanaan internal kampus atau mandiri' },
  ];

  for (const item of skimList) {
    const existing = await client.skimKegiatan.findFirst({ where: { nama: item.nama } });
    if (existing) {
      await client.skimKegiatan.update({
        where: { id: existing.id },
        data: { keterangan: item.keterangan },
      });
    } else {
      await client.skimKegiatan.create({ data: item });
    }
  }

  // 5. Seed Master Jenis Dokumen
  const jenisDokumenList = [
    { nama: 'Proposal Penelitian', keterangan: 'Dokumen usulan/proposal kegiatan penelitian' },
    { nama: 'SK Penugasan / Kontrak Penelitian', keterangan: 'Surat keputusan penugasan atau kontrak pendanaan' },
    { nama: 'Laporan Kemajuan', keterangan: 'Laporan kemajuan pelaksanaan penelitian' },
    { nama: 'Laporan Akhir', keterangan: 'Laporan akhir hasil pelaksanaan penelitian' },
    { nama: 'Artikel / Naskah Publikasi', keterangan: 'Full paper artikel jurnal atau prosiding' },
    { nama: 'Bukti Korespondensi / LoA', keterangan: 'Letter of Acceptance atau riwayat peer-review' },
    { nama: 'Sampul, Dewan Redaksi & Daftar Isi', keterangan: 'Dokumen pendukung jurnal/buku/prosiding' },
    { nama: 'Sertifikat / Surat Pencatatan HKI', keterangan: 'Sertifikat resmi DJKI / badan paten internasional' },
    { nama: 'Deskripsi / Spesifikasi Paten / Ciptaan', keterangan: 'Uraian teknis produk atau karya HKI' },
    { nama: 'Dokumen Pendukung Lainnya', keterangan: 'Lampiran tambahan pendukung verifikasi' },
  ];

  for (const item of jenisDokumenList) {
    const existing = await client.jenisDokumen.findFirst({ where: { nama: item.nama } });
    if (existing) {
      await client.jenisDokumen.update({
        where: { id: existing.id },
        data: { keterangan: item.keterangan },
      });
    } else {
      await client.jenisDokumen.create({ data: item });
    }
  }

  // 6. Seed Master Kategori Capaian (Untuk Publikasi Karya & HKI)
  const kategoriCapaianList = [
    {
      kode: 'CAP-PUB-JRN-INT',
      nama_capaian: 'Publikasi Jurnal Internasional Bereputasi',
      modul: ModulCapaian.PUBLIKASI,
      keterangan: 'Capaian artikel jurnal internasional terindeks bereputasi',
    },
    {
      kode: 'CAP-PUB-JRN-NAS',
      nama_capaian: 'Publikasi Jurnal Nasional Terakreditasi',
      modul: ModulCapaian.PUBLIKASI,
      keterangan: 'Capaian artikel jurnal nasional terakreditasi SINTA',
    },
    {
      kode: 'CAP-PUB-BUKU',
      nama_capaian: 'Buku Ajar / Buku Referensi / Monograf',
      modul: ModulCapaian.PUBLIKASI,
      keterangan: 'Capaian penerbitan buku ilmiah ber-ISBN/non-ISBN',
    },
    {
      kode: 'CAP-PUB-PROS',
      nama_capaian: 'Pemakalah Forum Ilmiah / Prosiding Seminar',
      modul: ModulCapaian.PUBLIKASI,
      keterangan: 'Capaian artikel prosiding konferensi nasional/internasional',
    },
    {
      kode: 'CAP-HKI-PATEN',
      nama_capaian: 'Paten / Paten Sederhana Terdaftar',
      modul: ModulCapaian.HKI,
      keterangan: 'Capaian kekayaan intelektual berupa paten invensi teknologi',
    },
    {
      kode: 'CAP-HKI-CIPTA',
      nama_capaian: 'Hak Cipta / Program Komputer / Karya Ilmiah',
      modul: ModulCapaian.HKI,
      keterangan: 'Capaian surat pencatatan ciptaan resmi',
    },
    {
      kode: 'CAP-HKI-TTG',
      nama_capaian: 'Produk Teknologi Terapan / Purwarupa Industri',
      modul: ModulCapaian.HKI,
      keterangan: 'Capaian produk inovasi, desain industri, atau teknologi tepat guna',
    },
    {
      kode: 'CAP-UMUM-WAJIB',
      nama_capaian: 'Luaran Wajib Penelitian',
      modul: ModulCapaian.SEMUA,
      keterangan: 'Capaian luaran utama dari pelaksanaan hibah penelitian',
    },
    {
      kode: 'CAP-UMUM-TAMBAHAN',
      nama_capaian: 'Luaran Tambahan Penelitian',
      modul: ModulCapaian.SEMUA,
      keterangan: 'Capaian luaran tambahan di luar target wajib penelitian',
    },
  ];

  const seededCapaianByKode: Record<string, string> = {};

  for (const item of kategoriCapaianList) {
    const row = await client.kategoriCapaian.upsert({
      where: { kode: item.kode },
      update: {
        nama_capaian: item.nama_capaian,
        modul: item.modul,
        keterangan: item.keterangan,
        is_active: true,
      },
      create: {
        capaian_id: generateRandomUuid(),
        ...item,
        is_active: true,
      },
    });
    seededCapaianByKode[item.kode] = row.capaian_id;
  }

  // 7. Seed Kategori Publikasi (UUID v4 acak)
  const kategoriPublikasiList = [
    { kode: 'JRN-SCOPUS-Q1', nama_kategori: 'JURNAL', tingkatan: 'SCOPUS Q1', point: 2000 },
    { kode: 'JRN-SCOPUS-Q2', nama_kategori: 'JURNAL', tingkatan: 'SCOPUS Q2', point: 1750 },
    { kode: 'JRN-SCOPUS-Q3', nama_kategori: 'JURNAL', tingkatan: 'SCOPUS Q3', point: 1500 },
    { kode: 'JRN-SCOPUS-Q4', nama_kategori: 'JURNAL', tingkatan: 'SCOPUS Q4', point: 1200 },
    { kode: 'JRN-SINTA-1', nama_kategori: 'JURNAL', tingkatan: 'SINTA 1', point: 1500 },
    { kode: 'JRN-SINTA-2', nama_kategori: 'JURNAL', tingkatan: 'SINTA 2', point: 1000 },
    { kode: 'JRN-SINTA-3', nama_kategori: 'JURNAL', tingkatan: 'SINTA 3', point: 750 },
    { kode: 'JRN-SINTA-4', nama_kategori: 'JURNAL', tingkatan: 'SINTA 4', point: 500 },
    { kode: 'JRN-SINTA-5', nama_kategori: 'JURNAL', tingkatan: 'SINTA 5', point: 300 },
    { kode: 'JRN-SINTA-6', nama_kategori: 'JURNAL', tingkatan: 'SINTA 6', point: 200 },
    { kode: 'JRN-NON-SINTA', nama_kategori: 'JURNAL', tingkatan: 'NON SINTA', point: 100 },
    { kode: 'BUKU-ISBN', nama_kategori: 'BUKU', tingkatan: 'BER-ISBN', point: 1000 },
    { kode: 'BUKU-NON-ISBN', nama_kategori: 'BUKU', tingkatan: 'NON-ISBN', point: 300 },
    { kode: 'PROS-INT-REP', nama_kategori: 'PROSIDING', tingkatan: 'INTERNASIONAL BEREPUTASI', point: 1000 },
    { kode: 'PROS-INT', nama_kategori: 'PROSIDING', tingkatan: 'INTERNASIONAL', point: 600 },
    { kode: 'PROS-NAS', nama_kategori: 'PROSIDING', tingkatan: 'NASIONAL', point: 300 },
  ];

  const seededKatPubByKode: Record<string, string> = {};

  for (const item of kategoriPublikasiList) {
    let row = await client.kategoriPublikasi.upsert({
      where: { kode: item.kode },
      update: {
        nama_kategori: item.nama_kategori,
        tingkatan: item.tingkatan,
        point: item.point,
      },
      create: {
        id: generateRandomUuid(),
        ...item,
      },
    });

    if (LEGACY_DUMMY_UUID_REGEX.test(row.id)) {
      row = await client.kategoriPublikasi.update({
        where: { id: row.id },
        data: { id: generateRandomUuid() },
      });
    }

    seededKatPubByKode[item.kode] = row.id;
  }

  // 8. Seed Kategori HKI (UUID v4 acak)
  const kategoriHkiList = [
    { kode: 'HKI-INT', nama_kategori: 'INTERNASIONAL', point: 1500 },
    { kode: 'HKI-NAS', nama_kategori: 'NASIONAL', point: 500 },
    { kode: 'HKI-LOK', nama_kategori: 'LOKAL', point: 200 },
  ];

  const seededKatHkiByKode: Record<string, string> = {};

  for (const item of kategoriHkiList) {
    let row = await client.kategoriHki.upsert({
      where: { kode: item.kode },
      update: {
        nama_kategori: item.nama_kategori,
        point: item.point,
      },
      create: {
        id: generateRandomUuid(),
        ...item,
      },
    });

    if (LEGACY_DUMMY_UUID_REGEX.test(row.id)) {
      row = await client.kategoriHki.update({
        where: { id: row.id },
        data: { id: generateRandomUuid() },
      });
    }

    seededKatHkiByKode[item.kode] = row.id;
  }

  // 9. Seed 2 Kolaborator Eksternal (UUID v4 acak)
  const kolabList = [
    {
      nama: 'Prof. Kenji Takahashi, Ph.D.',
      negara: 'Jepang',
      instansi: 'Tokyo Institute of Technology',
      jenkel: JenisKelamin.Laki_laki,
      email: 'k.takahashi@titech.ac.jp',
      no_hp: '+81-3-5734-2000',
      alamat: '2-12-1 Ookayama, Meguro-ku, Tokyo, Japan',
    },
    {
      nama: 'Dr. Sarah Jenkins',
      negara: 'Australia',
      instansi: 'The University of Melbourne',
      jenkel: JenisKelamin.Perempuan,
      email: 'sarah.jenkins@unimelb.edu.au',
      no_hp: '+61-3-9035-5511',
      alamat: 'Parkville VIC 3010, Melbourne, Australia',
    },
  ];

  const seededKolabIds: string[] = [];

  for (const item of kolabList) {
    const existing = await client.kolaboratorExternal.findFirst({
      where: { email: item.email },
    });

    if (existing) {
      const nextExtId = LEGACY_DUMMY_UUID_REGEX.test(existing.ext_id)
        ? generateRandomUuid()
        : existing.ext_id;

      const updated = await client.kolaboratorExternal.update({
        where: { ext_id: existing.ext_id },
        data: {
          ext_id: nextExtId,
          nama: item.nama,
          negara: item.negara,
          instansi: item.instansi,
          jenkel: item.jenkel,
          no_hp: item.no_hp,
          alamat: item.alamat,
        },
      });
      seededKolabIds.push(updated.ext_id);
    } else {
      const created = await client.kolaboratorExternal.create({
        data: {
          ext_id: generateRandomUuid(),
          ...item,
        },
      });
      seededKolabIds.push(created.ext_id);
    }
  }

  // Sinkronkan otomatis UUID acak hasil seed ke Postman Local Environment
  if (options.syncPostmanEnv) {
    const envCandidates = [
      path.resolve(process.cwd(), 'postman', 'Penelitian_Local_postman_environment_v2.json'),
      path.resolve(process.cwd(), 'postman', 'Penelitian_Local.postman_environment.json'),
    ];
    for (const envPath of envCandidates) {
      if (!fs.existsSync(envPath)) continue;
      try {
        const envJson = JSON.parse(fs.readFileSync(envPath, 'utf8'));
        const replacements: Record<string, string> = {
          fakultas_id: seededFakultasByKode['FTI'],
          prodi_id: seededProdiByKode['IF-S1'],
          dosen1_id: seededUserIds.dosen1,
          dosen2_id: seededUserIds.dosen2,
          mhs1_id: seededUserIds.mhs1,
          mhs2_id: seededUserIds.mhs2,
          ext1_id: seededKolabIds[0],
          kategori_publikasi_id: seededKatPubByKode['JRN-SINTA-1'],
          kategori_buku_id: seededKatPubByKode['BUKU-ISBN'],
          kategori_hki_id: seededKatHkiByKode['HKI-NAS'],
          kategori_capaian_publikasi_id: seededCapaianByKode['CAP-PUB-JRN-NAS'],
          kategori_capaian_hki_id: seededCapaianByKode['CAP-HKI-PATEN'],
        };

        if (Array.isArray(envJson.values)) {
          const existingKeys = new Set(envJson.values.map((v: any) => v.key));
          for (const [k, v] of Object.entries(replacements)) {
            if (!existingKeys.has(k)) {
              envJson.values.push({ key: k, value: v, type: 'default', enabled: true });
            }
          }
          // Hapus variabel legacy dosen_reviewer jika masih ada di environment
          envJson.values = envJson.values.filter(
            (entry: any) =>
              entry.key !== 'dosen_reviewer_token' && entry.key !== 'dosen_reviewer_id'
          );
          for (const entry of envJson.values) {
            if (entry && typeof entry.key === 'string' && replacements[entry.key]) {
              entry.value = replacements[entry.key];
            }
          }
          fs.writeFileSync(envPath, JSON.stringify(envJson, null, 2) + '\n', 'utf8');
          console.log(
            '🔄 Postman Environment (Penelitian_Local.postman_environment.json) telah disinkronkan.'
          );
        }
      } catch (err) {
        console.warn('⚠️ Gagal menyinkronkan file Postman Environment:', err);
      }
    }
  }

  console.log(
    '✅ Seeding selesai! Master Fakultas, Prodi, Kategori Capaian, 7 Akun Demo, & Master Data siap digunakan.'
  );
}

if (require.main === module) {
  runSeed(prisma, { syncPostmanEnv: true })
    .catch((err) => {
      console.error('❌ Gagal menjalankan seed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
