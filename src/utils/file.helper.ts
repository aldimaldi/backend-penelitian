import fs from 'fs-extra';
import path from 'path';
import { env } from '../config/env';
import { BadRequestError } from './errors';
import { parseJsonField, toOptionalInt, toOptionalString } from './parse.helper';

export type UploadFolder =
  | 'dokumen-penelitian'
  | 'dokumen-publikasi-karya'
  | 'dokumen-hki';

export interface IncomingDokumenItem {
  dokumen_id?: string;
  nama_dok?: string;
  jenis_dokumen_id?: number | string | null;
  keterangan?: string | null;
  keterangan_dok?: string | null;
  tautan_dok?: string | null;
  fileKey?: string;
}

export interface NormalizedDokumenPayload {
  dokumen_id?: string;
  nama_dok: string;
  jenis_dokumen_id: number | null;
  keterangan: string | null;
  tautan_dok: string | null;
  uploadedFilePath: string | null;
}

export function extractMulterFiles(reqFiles: unknown): Express.Multer.File[] {
  if (!reqFiles) return [];
  if (Array.isArray(reqFiles)) return reqFiles as Express.Multer.File[];
  if (typeof reqFiles === 'object') {
    return Object.values(reqFiles as Record<string, Express.Multer.File[]>).flat();
  }
  return [];
}

export async function cleanupUploadedFiles(files: Express.Multer.File[]): Promise<void> {
  if (!files || files.length === 0) return;
  await Promise.all(
    files.map(async (f) => {
      if (f?.path) {
        try {
          await fs.remove(f.path);
        } catch {
          // Ignore cleanup errors
        }
      }
    })
  );
}

export async function deleteStoredFile(storedPath?: string | null): Promise<void> {
  if (!storedPath) return;
  const normalizedRel = storedPath.replace(/^\/+/, '').replace(/^public[\\/]/, '');
  const fullPath = path.resolve(env.PUBLIC_ROOT, normalizedRel);
  if (!fullPath.startsWith(env.PUBLIC_ROOT)) {
    return;
  }
  try {
    if (await fs.pathExists(fullPath)) {
      await fs.remove(fullPath);
    }
  } catch {
    // Ignore file removal error
  }
}

export function toStoredPublicPath(folder: UploadFolder, filename: string): string {
  return `/public/${folder}/${filename}`;
}

/**
 * Mencocokkan array JSON `dokumen` (atau fallback field tunggal) dengan berkas Multer:
 * - Prioritas 1: `item.fileKey` cocok dengan `file.fieldname`
 * - Prioritas 2: `dokumen_file_${index}`
 * - Prioritas 3: fallback single-file `file` (untuk elemen pertama `index === 0`)
 */
export function resolveDokumenList(
  body: Record<string, unknown>,
  files: Express.Multer.File[],
  folder: UploadFolder,
  options: { isCreate: boolean }
): NormalizedDokumenPayload[] | undefined {
  const hasRawDokumen =
    body.dokumen !== undefined && body.dokumen !== null && body.dokumen !== '';

  let rawItems: IncomingDokumenItem[] | undefined;

  if (hasRawDokumen) {
    const parsed = parseJsonField<unknown>(body.dokumen, 'dokumen');
    if (!Array.isArray(parsed)) {
      throw BadRequestError("Field 'dokumen' harus berupa JSON array.");
    }
    rawItems = parsed as IncomingDokumenItem[];
  } else if (
    body.nama_dok !== undefined ||
    (options.isCreate && files.some((f) => f.fieldname === 'file' || f.fieldname === 'dokumen_file_0'))
  ) {
    // Fallback single-file / single-dokumen tanpa membungkus JSON array di Postman
    rawItems = [
      {
        dokumen_id: typeof body.dokumen_id === 'string' ? body.dokumen_id : undefined,
        nama_dok: typeof body.nama_dok === 'string' ? body.nama_dok : 'Dokumen Utama',
        jenis_dokumen_id: body.jenis_dokumen_id as number | string | null | undefined,
        keterangan: (body.keterangan ?? body.keterangan_dok) as string | null | undefined,
        tautan_dok: body.tautan_dok as string | null | undefined,
        fileKey: 'file',
      },
    ];
  } else {
    if (options.isCreate) {
      throw BadRequestError(
        'Minimal wajib menyertakan 1 dokumen pendukung (field JSON array `dokumen` beserta `file` atau `tautan_dok`).'
      );
    }
    return undefined;
  }

  if (rawItems.length < 1) {
    throw BadRequestError('Minimal wajib terdapat 1 dokumen pada setiap pengajuan.');
  }

  const usedFileIndexes = new Set<number>();

  const findMatchingFile = (item: IncomingDokumenItem, idx: number): Express.Multer.File | undefined => {
    const candidateKeys: string[] = [];
    if (item.fileKey && typeof item.fileKey === 'string') {
      candidateKeys.push(item.fileKey.trim());
    }
    candidateKeys.push(`dokumen_file_${idx}`);
    if (idx === 0) {
      candidateKeys.push('file');
    }

    for (const key of candidateKeys) {
      const foundIdx = files.findIndex(
        (f, fIndex) => !usedFileIndexes.has(fIndex) && f.fieldname === key
      );
      if (foundIdx !== -1) {
        usedFileIndexes.add(foundIdx);
        return files[foundIdx];
      }
    }
    return undefined;
  };

  return rawItems.map((item, idx) => {
    const namaDok = (item.nama_dok ?? '').toString().trim();
    if (!namaDok) {
      throw BadRequestError(`Dokumen ke-${idx + 1}: 'nama_dok' wajib diisi.`);
    }

    const matchedFile = findMatchingFile(item, idx);
    const uploadedFilePath = matchedFile
      ? toStoredPublicPath(folder, matchedFile.filename)
      : null;

    const tautanDok = toOptionalString(item.tautan_dok) ?? null;
    const keteranganVal =
      toOptionalString(item.keterangan !== undefined ? item.keterangan : item.keterangan_dok) ??
      null;
    const jenisDokId =
      toOptionalInt(item.jenis_dokumen_id, `dokumen[${idx}].jenis_dokumen_id`) ?? null;
    const dokumenId = toOptionalString(item.dokumen_id) ?? undefined;

    if (!dokumenId && !uploadedFilePath && !tautanDok) {
      throw BadRequestError(
        `Dokumen ke-${idx + 1} ('${namaDok}'): wajib melampirkan minimal salah satu antara berkas upload ('file' / 'dokumen_file_${idx}') atau 'tautan_dok'.`
      );
    }

    return {
      dokumen_id: dokumenId,
      nama_dok: namaDok,
      jenis_dokumen_id: jenisDokId,
      keterangan: keteranganVal,
      tautan_dok: tautanDok,
      uploadedFilePath,
    };
  });
}
