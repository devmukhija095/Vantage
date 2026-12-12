import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: '../../.env' });
dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default('0.0.0.0'),
  WEB_ORIGIN: z.string().default('http://localhost:4200'),
  APP_BASE_URL: z.string().default('http://localhost:4200'),

  GEMINI_API_KEY: z.string().default(''),
  LIVEKIT_URL: z.string().default(''),
  LIVEKIT_API_KEY: z.string().default(''),
  LIVEKIT_API_SECRET: z.string().default(''),

  TAVILY_API_KEY: z.string().default(''),
  GITHUB_TOKEN: z.string().default(''),

  ADZUNA_APP_ID: z.string().default(''),
  ADZUNA_APP_KEY: z.string().default(''),
  ADZUNA_COUNTRY: z.string().default('in'),
  RAPIDAPI_KEY: z.string().default(''),

  SUPABASE_URL: z.string().default(''),
  SUPABASE_ANON_KEY: z.string().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().default(''),
  DATABASE_URL: z.string().default(''),

  RESEND_API_KEY: z.string().default(''),
  EMAIL_FROM: z.string().default('Vantage <onboarding@resend.dev>'),
  DEFAULT_NOTIFICATION_EMAIL: z.string().email().default('devmukhija999@gmail.com'),

  DAILY_RESEARCH_JOB_LIMIT: z.coerce.number().int().positive().default(10),
  DAILY_EMAIL_LIMIT: z.coerce.number().int().positive().default(10),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export const env: AppEnv = EnvSchema.parse(process.env);
