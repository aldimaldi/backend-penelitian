import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';
import { Prisma } from '../config/prisma';
import { AppError } from '../utils/errors';
import { cleanupUploadedFiles, extractMulterFiles } from '../utils/file.helper';

export function notFoundHandler(_req: Request, res: Response): Response {
  return res.status(404).json({
    success: false,
    status: false,
    message: 'Layanan yang diminta tidak ditemukan.',
  });
}

export async function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<Response> {
  // Bersihkan otomatis semua file baru yang terunggah apabila request gagal
  const uploadedFiles = extractMulterFiles(req.files);
  if (req.file) {
    uploadedFiles.push(req.file);
  }
  if (uploadedFiles.length > 0) {
    await cleanupUploadedFiles(uploadedFiles);
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      status: false,
      message: err.message,
      ...(err.details ? { errors: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    const formattedErrors = err.errors.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return res.status(400).json({
      success: false,
      status: false,
      message: formattedErrors[0]?.message || 'Periksa kembali kelengkapan data yang dikirimkan.',
      errors: formattedErrors,
    });
  }

  if (err instanceof multer.MulterError) {
    let message = 'Gagal mengunggah berkas. Periksa kembali berkas Anda.';
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = 'Ukuran berkas melebihi batas maksimal yang diizinkan.';
    } else if (err.code === 'LIMIT_FILE_COUNT') {
      message = 'Jumlah berkas yang diunggah melebihi batas maksimal.';
    }
    return res.status(400).json({
      success: false,
      status: false,
      message,
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res.status(409).json({
        success: false,
        status: false,
        message: 'Data sudah terdaftar di dalam sistem.',
      });
    }
    if (err.code === 'P2003') {
      return res.status(400).json({
        success: false,
        status: false,
        message: 'Data terkait tidak valid atau masih digunakan oleh data lain.',
      });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({
        success: false,
        status: false,
        message: 'Data tidak ditemukan.',
      });
    }
    if (err.code === 'P2023') {
      return res.status(400).json({
        success: false,
        status: false,
        message: 'Parameter identifikasi data tidak valid.',
      });
    }
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return res.status(400).json({
      success: false,
      status: false,
      message: 'Permintaan tidak dapat diproses. Periksa kembali data yang dikirimkan.',
    });
  }

  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({
      success: false,
      status: false,
      message: 'Format data permintaan tidak valid.',
    });
  }

  console.error('[Unhandled Error]:', err);
  return res.status(500).json({
    success: false,
    status: false,
    message: 'Terjadi kendala pada server. Silakan coba beberapa saat lagi.',
  });
}
