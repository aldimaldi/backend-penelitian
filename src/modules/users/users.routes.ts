import { Router } from 'express';
import { Role } from '../../config/prisma';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { asyncHandler } from '../../utils/response';
import {
  adminCreateUser,
  adminDeleteUser,
  adminGetUserDetail,
  adminListUsers,
  adminUpdateUser,
  listDosenOptions,
  listMahasiswaOptions,
  listReviewers,
} from './users.controller';

export const usersRouter = Router();
usersRouter.use(authenticate);
usersRouter.get('/dosen', asyncHandler(listDosenOptions));
usersRouter.get('/mahasiswa', asyncHandler(listMahasiswaOptions));
usersRouter.get('/reviewers', asyncHandler(listReviewers));

export const adminUsersRouter = Router();
adminUsersRouter.use(authenticate, authorizeRoles(Role.Admin));
adminUsersRouter.get('/', asyncHandler(adminListUsers));
adminUsersRouter.get('/:userId', asyncHandler(adminGetUserDetail));
adminUsersRouter.post('/', asyncHandler(adminCreateUser));
adminUsersRouter.put('/:userId', asyncHandler(adminUpdateUser));
adminUsersRouter.patch('/:userId', asyncHandler(adminUpdateUser));
adminUsersRouter.delete('/:userId', asyncHandler(adminDeleteUser));
