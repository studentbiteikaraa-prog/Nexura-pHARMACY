import { z } from 'zod';

export const healthQuerySchema = z.object({
  includeDb: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v !== 'false'),
});

export type HealthQuery = z.infer<typeof healthQuerySchema>;
