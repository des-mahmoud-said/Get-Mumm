import { defineConfig } from "drizzle-kit";
import path from "path";

// DATABASE_URL is validated when drizzle-kit invokes the config function,
// not at module import time, so the config can be loaded without a DB.
export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL,
  },
});
