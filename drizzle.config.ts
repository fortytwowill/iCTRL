import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./server/db/schema.ts",
  out: "./server/drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: (process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL)!,
  },
});
