/**
 * Imports Miss C's community service hours sheet from the command line.
 * (Staff can do the same from Admin → CM2 Bucks → Service hours → Import sheet.)
 *
 *   npx tsx --conditions=react-server scripts/import-service-hours.ts <file.csv>           # dry run
 *   npx tsx --conditions=react-server scripts/import-service-hours.ts <file.csv> --apply   # write
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local" });
config();

async function main() {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file) throw new Error("Usage: import-service-hours.ts <file.csv> [--apply]");
  const { importServiceSheet } = await import("../src/lib/service-import");
  const res = await importServiceSheet(readFileSync(file), { apply });
  res.report.forEach((l) => console.log(l));
  if (!apply) console.log("Dry run only. Re-run with --apply to save.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
