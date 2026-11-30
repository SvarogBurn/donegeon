// The build's last step (render.yaml): `prisma migrate deploy`. When the database can't be reached (Neon asleep past the
// month's allowance, or down) the build goes on without it and leaves .migrations-pending: the server then starts as if
// the database were away and migrates once it answers (src/lib/database.ts). Any other failure still fails the build.
import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const backend = path.resolve(import.meta.dirname, "..");
const pending = path.join(backend, ".migrations-pending");
const cli = createRequire(import.meta.url).resolve("prisma/build/index.js");

const run = spawnSync(process.execPath, [cli, "migrate", "deploy"], { cwd: backend, encoding: "utf8", env: process.env });
process.stdout.write(run.stdout ?? "");
process.stderr.write(run.stderr ?? "");
const output = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;

if (run.status === 0) {
  rmSync(pending, { force: true });
} else if (/P1001|P1002|P1017|exceeded the .*quota|Can't reach database server/i.test(output)) {
  writeFileSync(pending, `${new Date().toISOString()}\n`);
  console.log("\nThe database can't be reached, so it is migrated by the server once it answers (.migrations-pending).");
} else {
  process.exit(run.status ?? 1);
}
