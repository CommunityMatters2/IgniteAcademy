/**
 * Imports Miss C's community service hours sheet (CSV exported from Excel):
 * first column = student name, then one column per event, then "Total Hours".
 *
 *   npx tsx --conditions=react-server scripts/import-service-hours.ts <file.csv>           # dry run
 *   npx tsx --conditions=react-server scripts/import-service-hours.ts <file.csv> --apply   # write
 *
 * Creates any missing service events, then adds each cell as approved hours.
 * Safe to re-run: a student who already has hours for an event is skipped.
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local" });
config();

const IMPORT_NOTE = "Imported from the CM2 community service hours sheet";

/** Excel saves CSV as Windows-1252 unless told otherwise. */
function decode(buf: Buffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

/** Minimal RFC 4180 parser (quoted fields may contain commas and newlines). */
function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  if (cell || row.length) endRow();
  return rows;
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
/** Lowercase letters only, so "Kmani Robinson " and "A’Nyah"/"A'Nyah"/"A�Nyah" all compare equal. */
const nameKey = (s: string) =>
  tidy(s)
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii)\.?$/, "")
    .replace(/[^a-z]/g, "");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Program year runs Sept–June: Sept–Dec dates are the start year, Jan–Aug the next. */
const START_YEAR = 2026;
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
function firstFriday(y: number, m: number) {
  const dow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return 1 + ((5 - dow + 7) % 7);
}

/** "First Friday 09/2026" → first Friday of Sept 2026; "CropWalk" → no date; "T1D Walk 10/25" → 2026-10-25. */
function parseEvent(header: string): { name: string; date: string | null } {
  const h = tidy(header);
  const monthYear = h.match(/^(.*?)\s*(\d{1,2})\/(\d{4})$/);
  if (monthYear) {
    const [, base, m, y] = monthYear;
    const mm = Number(m);
    const yy = Number(y);
    return { name: `${base} – ${MONTHS[mm - 1]} ${yy}`, date: iso(yy, mm, firstFriday(yy, mm)) };
  }
  const md = h.match(/^(.*?)\s*(\d{1,2})\/(\d{1,2})$/);
  if (md) {
    const [, base, m, d] = md;
    const mm = Number(m);
    return { name: base, date: iso(mm >= 9 ? START_YEAR : START_YEAR + 1, mm, Number(d)) };
  }
  return { name: h, date: null };
}

async function main() {
  const file = process.argv[2];
  const apply = process.argv.includes("--apply");
  if (!file) throw new Error("Usage: import-service-hours.ts <file.csv> [--apply]");

  const rows = parseCsv(decode(readFileSync(file)));
  const header = rows[0];
  const totalCol = header.findIndex((h) => /total\s*hours/i.test(h));
  if (totalCol < 2) throw new Error("Couldn't find the “Total Hours” column.");
  const events = header.slice(1, totalCol).map(parseEvent);

  type Entry = { student: string; eventIdx: number; hours: number };
  const entries: Entry[] = [];
  const sheetTotals = new Map<string, number>();
  const problems: string[] = [];
  for (const r of rows.slice(1)) {
    const student = tidy(r[0] ?? "");
    if (!student || /^total/i.test(student)) continue;
    let sum = 0;
    events.forEach((_, i) => {
      const raw = tidy(r[i + 1] ?? "");
      if (!raw) return;
      const hours = Number(raw);
      if (!(hours > 0 && hours <= 24)) return problems.push(`${student}: “${raw}” under ${events[i].name} isn't a number of hours`);
      entries.push({ student, eventIdx: i, hours });
      sum += hours;
    });
    const total = Number(tidy(r[totalCol] ?? "")) || 0;
    sheetTotals.set(student, sum);
    if (total !== sum) problems.push(`${student}: cells add up to ${sum} but Total Hours says ${total}`);
  }
  const grand = entries.reduce((n, e) => n + e.hours, 0);
  console.log(`Sheet: ${sheetTotals.size} students · ${events.length} events · ${entries.length} entries · ${grand} hours`);
  for (const e of events) console.log(`  event: ${e.name}${e.date ? ` (${e.date})` : " (no date in sheet)"}`);
  problems.forEach((p) => console.warn(`  ⚠ ${p}`));

  if (process.env.VERCEL && !process.env.DATABASE_URL) throw new Error("DATABASE_URL not set.");
  const { db } = await import("../src/db");
  const s = await import("../src/db/schema");
  const { and, eq } = await import("drizzle-orm");

  // Match sheet names to student accounts.
  const users = await db.select({ id: s.user.id, name: s.user.name, role: s.user.role }).from(s.user);
  const students = users.filter((u) => (u.role ?? "student") === "student");
  const byKey = new Map<string, typeof students>();
  for (const u of students) byKey.set(nameKey(u.name), [...(byKey.get(nameKey(u.name)) ?? []), u]);
  const matched = new Map<string, string>();
  const unmatched: string[] = [];
  for (const name of sheetTotals.keys()) {
    const hits = byKey.get(nameKey(name)) ?? [];
    if (hits.length === 1) matched.set(name, hits[0].id);
    else unmatched.push(hits.length > 1 ? `${name} (more than one account with this name)` : name);
  }
  console.log(`\nMatched ${matched.size} of ${sheetTotals.size} students to accounts.`);
  if (unmatched.length) console.warn(`  Not matched (no hours imported for them):\n    - ${unmatched.join("\n    - ")}`);

  // Events: reuse one with the same name, else create.
  const existingEvents = await db.select().from(s.serviceEvent);
  const eventIds: (string | null)[] = [];
  for (const [i, ev] of events.entries()) {
    const found = existingEvents.find((x) => nameKey(x.name) === nameKey(ev.name));
    const values = entries.filter((e) => e.eventIdx === i).map((e) => e.hours);
    const common = values.sort((a, b) => values.filter((v) => v === b).length - values.filter((v) => v === a).length)[0] ?? 2;
    if (found) eventIds.push(found.id);
    else if (apply) {
      const [row] = await db.insert(s.serviceEvent).values({ name: ev.name, date: ev.date, defaultHours: common }).returning({ id: s.serviceEvent.id });
      eventIds.push(row.id);
    } else eventIds.push(null);
  }

  let added = 0;
  let skipped = 0;
  const fallbackDate = new Date().toISOString().slice(0, 10);
  for (const e of entries) {
    const userId = matched.get(e.student);
    if (!userId) continue;
    const eventId = eventIds[e.eventIdx];
    if (eventId) {
      const dupe = await db.query.serviceHour.findFirst({
        where: and(eq(s.serviceHour.userId, userId), eq(s.serviceHour.eventId, eventId)),
      });
      if (dupe) {
        skipped++;
        continue;
      }
    }
    if (apply) {
      await db.insert(s.serviceHour).values({
        userId,
        organization: events[e.eventIdx].name,
        eventId,
        date: events[e.eventIdx].date ?? fallbackDate,
        hours: e.hours,
        status: "approved",
        reviewedAt: new Date(),
        note: IMPORT_NOTE,
      });
    }
    added++;
  }
  const verb = apply ? "Added" : "Would add";
  console.log(`\n${verb} ${added} entries${skipped ? `, skipped ${skipped} already imported` : ""}.`);
  if (!apply) console.log("Dry run only. Re-run with --apply to save.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
