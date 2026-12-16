export class AppError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export const BadRequestError = (
  message = 'Permintaan tidak dapat diproses. Periksa kembali data yang dikirimkan.',
  details?: unknown
) => new AppError(message, 400, details);

export const UnauthorizedError = (
  message = 'Sesi telah berakhir atau tidak valid. Silakan masuk kembali.'
) => new AppError(message, 401);

export const ForbiddenError = (
  message = 'Akses ditolak. Anda tidak memiliki izin untuk melakukan tindakan ini.'
) => new AppError(message, 403);

export const NotFoundError = (message = 'Data tidak ditemukan.') =>
  new AppError(message, 404);

export const ConflictError = (
  message = 'Data sudah terdaftar di dalam sistem.',
  details?: unknown
) => new AppError(message, 409, details);
