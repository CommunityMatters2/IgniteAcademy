/** Who a form is assigned to. Pure helpers shared by student pages, actions and admin views. */
export type FormAudience = { audience: string; recipientIds: string[] | null };

export function isAssigned(f: FormAudience, student: { id: string; cohortId: string | null | undefined }) {
  if (f.audience === "all") return true;
  if (f.audience === "selected") return (f.recipientIds ?? []).includes(student.id);
  return Boolean(student.cohortId) && f.audience === student.cohortId;
}

export function audienceLabel(f: FormAudience, cohorts: { id: string; name: string }[]) {
  if (f.audience === "all") return "All students";
  if (f.audience === "selected") {
    const n = f.recipientIds?.length ?? 0;
    return `${n} selected student${n === 1 ? "" : "s"}`;
  }
  return cohorts.find((c) => c.id === f.audience)?.name ?? "A group";
}

/** Accepts "https://…" or a bare domain ("waiver.skyzone.com/…") and returns a safe https URL, or null. */
export function normalizeUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}
