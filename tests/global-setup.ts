/// <reference types="node" />
import { execSync } from "node:child_process";

export default function setup() {
  const url = process.env.DATABASE_URL ?? "";
  if (!new URL(url).pathname.includes("test")) {
    throw new Error(
      "Tests need a DATABASE_URL whose database name contains 'test'.",
    );
  }
  execSync("npx prisma migrate deploy", { stdio: "inherit" });
  execSync("npx tsx prisma/seed.ts", { stdio: "inherit" });
}
