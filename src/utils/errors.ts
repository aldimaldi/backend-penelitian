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

export const BadRequestError = (message: string, details?: unknown) =>
  new AppError(message, 400, details);

export const UnauthorizedError = (message = 'Sesi tidak valid atau token tidak ditemukan.') =>
  new AppError(message, 401);

export const ForbiddenError = (message = 'Anda tidak memiliki hak akses untuk aksi ini.') =>
  new AppError(message, 403);

export const NotFoundError = (message = 'Data tidak ditemukan.') =>
  new AppError(message, 404);

export const ConflictError = (message: string, details?: unknown) =>
  new AppError(message, 409, details);
