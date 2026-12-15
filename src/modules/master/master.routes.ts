import { Router } from 'express';
import { Role } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/response';
import {
  createFakultas,
  createJenisDokumen,
  createKategoriCapaian,
  createKategoriHki,
  createKategoriPublikasi,
  createKelompokBidang,
  createKolaboratorExternal,
  createProdi,
  createSkimKegiatan,
  deleteFakultas,
  deleteJenisDokumen,
  deleteKategoriCapaian,
  deleteKategoriHki,
  deleteKategoriPublikasi,
  deleteKelompokBidang,
  deleteKolaboratorExternal,
  deleteProdi,
  deleteSkimKegiatan,
  getDetailKolaboratorExternal,
  getFakultas,
  getJenisDokumen,
  getKategoriCapaian,
  getKategoriHki,
  getKategoriPublikasi,
  getKelompokBidang,
  getKolaboratorExternal,
  getProdi,
  getSkimKegiatan,
  updateFakultas,
  updateJenisDokumen,
  updateKategoriCapaian,
  updateKategoriHki,
  updateKategoriPublikasi,
  updateKelompokBidang,
  updateKolaboratorExternal,
  updateProdi,
  updateSkimKegiatan,
} from './master.controller';

export const masterRouter = Router();
masterRouter.use(authenticate);

// Master Fakultas
masterRouter.get('/fakultas', asyncHandler(getFakultas));
masterRouter.post('/fakultas', authorizeRoles(Role.Admin), asyncHandler(createFakultas));
masterRouter.put('/fakultas/:id', authorizeRoles(Role.Admin), asyncHandler(updateFakultas));
masterRouter.delete('/fakultas/:id', authorizeRoles(Role.Admin), asyncHandler(deleteFakultas));

// Master Program Studi (Prodi)
masterRouter.get('/prodi', asyncHandler(getProdi));
masterRouter.post('/prodi', authorizeRoles(Role.Admin), asyncHandler(createProdi));
masterRouter.put('/prodi/:id', authorizeRoles(Role.Admin), asyncHandler(updateProdi));
masterRouter.delete('/prodi/:id', authorizeRoles(Role.Admin), asyncHandler(deleteProdi));

// Master Kategori Capaian (Publikasi Karya & HKI)
masterRouter.get('/kategori-capaian', asyncHandler(getKategoriCapaian));
masterRouter.post('/kategori-capaian', authorizeRoles(Role.Admin), asyncHandler(createKategoriCapaian));
masterRouter.put('/kategori-capaian/:id', authorizeRoles(Role.Admin), asyncHandler(updateKategoriCapaian));
masterRouter.delete('/kategori-capaian/:id', authorizeRoles(Role.Admin), asyncHandler(deleteKategoriCapaian));

// Kelompok Bidang
masterRouter.get('/kelompok-bidang', asyncHandler(getKelompokBidang));
masterRouter.post('/kelompok-bidang', authorizeRoles(Role.Admin), asyncHandler(createKelompokBidang));
masterRouter.put('/kelompok-bidang/:id', authorizeRoles(Role.Admin), asyncHandler(updateKelompokBidang));
masterRouter.delete('/kelompok-bidang/:id', authorizeRoles(Role.Admin), asyncHandler(deleteKelompokBidang));

// Skim Kegiatan
masterRouter.get('/skim-kegiatan', asyncHandler(getSkimKegiatan));
masterRouter.post('/skim-kegiatan', authorizeRoles(Role.Admin), asyncHandler(createSkimKegiatan));
masterRouter.put('/skim-kegiatan/:id', authorizeRoles(Role.Admin), asyncHandler(updateSkimKegiatan));
masterRouter.delete('/skim-kegiatan/:id', authorizeRoles(Role.Admin), asyncHandler(deleteSkimKegiatan));

// Jenis Dokumen
masterRouter.get('/jenis-dokumen', asyncHandler(getJenisDokumen));
masterRouter.post('/jenis-dokumen', authorizeRoles(Role.Admin), asyncHandler(createJenisDokumen));
masterRouter.put('/jenis-dokumen/:id', authorizeRoles(Role.Admin), asyncHandler(updateJenisDokumen));
masterRouter.delete('/jenis-dokumen/:id', authorizeRoles(Role.Admin), asyncHandler(deleteJenisDokumen));

// Alias Kategori di bawah /api/master/kategori/*
masterRouter.get('/kategori/publikasi', asyncHandler(getKategoriPublikasi));
masterRouter.post('/kategori/publikasi', authorizeRoles(Role.Admin), asyncHandler(createKategoriPublikasi));
masterRouter.put('/kategori/publikasi/:id', authorizeRoles(Role.Admin), asyncHandler(updateKategoriPublikasi));
masterRouter.delete('/kategori/publikasi/:id', authorizeRoles(Role.Admin), asyncHandler(deleteKategoriPublikasi));

masterRouter.get('/kategori/hki', asyncHandler(getKategoriHki));
masterRouter.post('/kategori/hki', authorizeRoles(Role.Admin), asyncHandler(createKategoriHki));
masterRouter.put('/kategori/hki/:id', authorizeRoles(Role.Admin), asyncHandler(updateKategoriHki));
masterRouter.delete('/kategori/hki/:id', authorizeRoles(Role.Admin), asyncHandler(deleteKategoriHki));

masterRouter.get('/kategori/capaian', asyncHandler(getKategoriCapaian));
masterRouter.post('/kategori/capaian', authorizeRoles(Role.Admin), asyncHandler(createKategoriCapaian));
masterRouter.put('/kategori/capaian/:id', authorizeRoles(Role.Admin), asyncHandler(updateKategoriCapaian));
masterRouter.delete('/kategori/capaian/:id', authorizeRoles(Role.Admin), asyncHandler(deleteKategoriCapaian));

// Router utama /api/kategori/*
export const kategoriRouter = Router();
kategoriRouter.use(authenticate);

kategoriRouter.get('/publikasi', asyncHandler(getKategoriPublikasi));
kategoriRouter.post('/publikasi', authorizeRoles(Role.Admin), asyncHandler(createKategoriPublikasi));
kategoriRouter.put('/publikasi/:id', authorizeRoles(Role.Admin), asyncHandler(updateKategoriPublikasi));
kategoriRouter.delete('/publikasi/:id', authorizeRoles(Role.Admin), asyncHandler(deleteKategoriPublikasi));

kategoriRouter.get('/hki', asyncHandler(getKategoriHki));
kategoriRouter.post('/hki', authorizeRoles(Role.Admin), asyncHandler(createKategoriHki));
kategoriRouter.put('/hki/:id', authorizeRoles(Role.Admin), asyncHandler(updateKategoriHki));
kategoriRouter.delete('/hki/:id', authorizeRoles(Role.Admin), asyncHandler(deleteKategoriHki));

kategoriRouter.get('/capaian', asyncHandler(getKategoriCapaian));
kategoriRouter.post('/capaian', authorizeRoles(Role.Admin), asyncHandler(createKategoriCapaian));
kategoriRouter.put('/capaian/:id', authorizeRoles(Role.Admin), asyncHandler(updateKategoriCapaian));
kategoriRouter.delete('/capaian/:id', authorizeRoles(Role.Admin), asyncHandler(deleteKategoriCapaian));

// Router /api/kolaborator-external
export const kolaboratorExternalRouter = Router();
kolaboratorExternalRouter.use(authenticate);

kolaboratorExternalRouter.get('/', asyncHandler(getKolaboratorExternal));
kolaboratorExternalRouter.get('/:extId', asyncHandler(getDetailKolaboratorExternal));
kolaboratorExternalRouter.post(
  '/',
  authorizeRoles(Role.Dosen, Role.Mahasiswa, Role.Admin),
  asyncHandler(createKolaboratorExternal)
);
kolaboratorExternalRouter.put(
  '/:extId',
  authorizeRoles(Role.Dosen, Role.Mahasiswa, Role.Admin),
  asyncHandler(updateKolaboratorExternal)
);
kolaboratorExternalRouter.delete(
  '/:extId',
  authorizeRoles(Role.Admin),
  asyncHandler(deleteKolaboratorExternal)
);
