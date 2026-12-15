import { Router } from 'express';
import { authenticate, guardKaryaMutation } from '../../middlewares/auth.middleware';
import { createUploadMiddleware } from '../../middlewares/upload.middleware';
import { asyncHandler } from '../../utils/response';
import {
  addDokumenPublikasi,
  addPublikasi,
  deleteDokumenPublikasi,
  deletePublikasi,
  detailDokumenPublikasi,
  detailPublikasi,
  editDokumenPublikasi,
  editPublikasi,
  getPublikasi,
} from './publikasi.controller';

const router = Router();
const uploadPublikasi = createUploadMiddleware('dokumen-publikasi-karya');

router.use(authenticate);

// Read Endpoints
router.get('/getPublikasi', asyncHandler(getPublikasi));
router.get('/detailPublikasi/:publikasiId', asyncHandler(detailPublikasi));
router.get('/detailDokumen/:dokumenId', asyncHandler(detailDokumenPublikasi));

// Mutating Endpoints (Dosen, Mahasiswa, Admin)
router.post('/addPublikasi', guardKaryaMutation, uploadPublikasi, asyncHandler(addPublikasi));
router.put(
  '/editPublikasi/:publikasiId',
  guardKaryaMutation,
  uploadPublikasi,
  asyncHandler(editPublikasi)
);
router.patch(
  '/editPublikasi/:publikasiId',
  guardKaryaMutation,
  uploadPublikasi,
  asyncHandler(editPublikasi)
);
router.delete(
  '/deletePublikasi/:publikasiId',
  guardKaryaMutation,
  asyncHandler(deletePublikasi)
);

// CRUD Dokumen Publikasi Karya
router.post('/addDokumen', guardKaryaMutation, uploadPublikasi, asyncHandler(addDokumenPublikasi));
router.put(
  '/editDokumen/:dokumenId',
  guardKaryaMutation,
  uploadPublikasi,
  asyncHandler(editDokumenPublikasi)
);
router.patch(
  '/editDokumen/:dokumenId',
  guardKaryaMutation,
  uploadPublikasi,
  asyncHandler(editDokumenPublikasi)
);
router.delete(
  '/deleteDokumen/:dokumenId',
  guardKaryaMutation,
  asyncHandler(deleteDokumenPublikasi)
);

export default router;
