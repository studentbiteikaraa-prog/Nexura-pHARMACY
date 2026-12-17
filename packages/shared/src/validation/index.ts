import { z } from 'zod';

export const uuidSchema = z.string().uuid('Invalid UUID format');

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

export const languageSchema = z.enum(['en', 'ur']);

export const idempotencyHeaderSchema = z.string().uuid('Idempotency key must be a valid UUID');

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password is too long')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const loginSchema = z.object({
  identifier: z.string().trim().min(2, 'Username or email is required').max(150),
  password: z.string().min(1, 'Password is required').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: strongPasswordSchema,
});

export const requestPasswordResetSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Invalid reset token'),
  newPassword: strongPasswordSchema,
});

export const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(
      /^[a-zA-Z0-9._-]+$/,
      'Username may contain letters, numbers, dots, underscores, hyphens',
    ),
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(150),
  password: strongPasswordSchema,
  roleIds: z.array(uuidSchema).min(1, 'At least one role is required'),
  preferredLang: z.enum(['EN', 'UR']).default('EN'),
  mustChangePassword: z.boolean().default(false),
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
  unlockAccount: z.boolean().optional(),
});

export const updateUserRolesSchema = z.object({
  roleIds: z.array(uuidSchema).min(1, 'At least one role is required'),
});

export const updateRolePermissionsSchema = z.object({
  permissionCodes: z.array(z.string().min(3).max(80)),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;
export type UpdateUserRolesInput = z.infer<typeof updateUserRolesSchema>;
export type UpdateRolePermissionsInput = z.infer<typeof updateRolePermissionsSchema>;
