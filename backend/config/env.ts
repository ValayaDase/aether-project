import { z } from "zod";

const envSchema = z.object({
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  FRONTEND_URL: z.string().url().default("http://localhost:3000"),
  PORT: z.coerce.number().int().positive().default(5000),
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_SLUG: z.string().optional(),
  GITHUB_PRIVATE_KEY_PATH: z.string().optional(),
  BACKEND_URL: z.string().url().default("http://localhost:5000"),
  NEO4J_URI: z.string().min(1, "NEO4J_URI is required"),
  NEO4J_USERNAME: z.string().min(1, "NEO4J_USERNAME is required"),
  NEO4J_PASSWORD: z.string().min(1, "NEO4J_PASSWORD is required")
});

const result = envSchema.safeParse(process.env);
if (!result.success) {
  const missing = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`Backend configuration is invalid: ${missing}. Copy .env.example to .env and fill in the values.`);
}

export const env = result.data;
