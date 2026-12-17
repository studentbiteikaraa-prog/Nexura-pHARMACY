import { z } from 'zod';

const webEnvSchema = z.object({
  VITE_API_BASE_URL: z
    .string()
    .min(1)
    .default(import.meta.env.PROD ? '/api/v1' : 'http://localhost:4000/api/v1'),
  VITE_APP_NAME: z.string().min(1).default('Nexura Pharmacy'),
  VITE_DEFAULT_CURRENCY: z.literal('PKR').default('PKR'),
  VITE_DEFAULT_LANG: z.enum(['en', 'ur']).default('en'),
});

const parsed = webEnvSchema.safeParse({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_APP_NAME: import.meta.env.VITE_APP_NAME,
  VITE_DEFAULT_CURRENCY: import.meta.env.VITE_DEFAULT_CURRENCY,
  VITE_DEFAULT_LANG: import.meta.env.VITE_DEFAULT_LANG,
});

export const webEnv = parsed.success
  ? parsed.data
  : {
      VITE_API_BASE_URL: import.meta.env.PROD ? '/api/v1' : 'http://localhost:4000/api/v1',
      VITE_APP_NAME: 'Nexura Pharmacy',
      VITE_DEFAULT_CURRENCY: 'PKR' as const,
      VITE_DEFAULT_LANG: 'en' as const,
    };
