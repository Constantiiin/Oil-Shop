import "dotenv/config"
import { z } from "zod"

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().default(3001),
  CLIENT_URL: z.string().min(1),
  NODE_ENV: z.enum(["development", "production"]).default("development"),
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  BREVO_API_KEY: z.string().min(1),
  BREVO_SENDER_EMAIL: z.string().email(),
  BOOKINGS_NOTIFY_EMAIL: z.string().email(),
  FIREBASE_PROJECT_ID: z.string().min(1),
  ADMIN_EMAIL: z.string().email(),
  DEMO_EMAIL: z.string().email(),
})

export const env = envSchema.parse(process.env)