// Pure academic-year rules (no database).
const day = (value) => {
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
};

// year: { startDate, endDate, terms: [{ name, startDate, endDate }] }
// Returns a list of error strings (empty = valid).
export const validateYear = (year) => {
  const errors = [];
  const s = day(year.startDate);
  const e = day(year.endDate);
  if (s === null || e === null) return ["startDate and endDate must be valid dates"];
  if (s >= e) errors.push("The academic year must end after it starts");

  const terms = year.terms || [];
  const names = new Set();
  const parsed = [];
  terms.forEach((t, i) => {
    const label = t?.name ? `"${t.name}"` : `#${i + 1}`;
    if (!t || typeof t.name !== "string" || !t.name.trim()) errors.push(`Term ${label} needs a name`);
    else if (names.has(t.name.trim().toLowerCase())) errors.push(`Term name ${label} is used twice`);
    else names.add(t.name.trim().toLowerCase());
    const ts = day(t?.startDate);
    const te = day(t?.endDate);
    if (ts === null || te === null) return errors.push(`Term ${label} needs valid dates`);
    if (ts >= te) return errors.push(`Term ${label} must end after it starts`);
    if (ts < s || te > e) errors.push(`Term ${label} must be inside the academic year`);
    parsed.push({ label, ts, te });
  });
  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      if (parsed[i].ts < parsed[j].te && parsed[j].ts < parsed[i].te) errors.push(`Terms ${parsed[i].label} and ${parsed[j].label} overlap`);
    }
  }
  return errors;
};

// True when [startDate, endDate] of `year` overlaps any of `others` (other years of the SAME school).
export const overlapsAnyYear = (year, others) => {
  const s = day(year.startDate);
  const e = day(year.endDate);
  return others.find((o) => s < day(o.endDate) && day(o.startDate) < e) || null;
};

// Records belonging to a closed year are historical and read-only.
export const isYearWritable = (year) => !!year && year.status !== "closed";

// Is `date` inside the year?
export const dateInYear = (date, year) => {
  const d = day(date);
  return d !== null && d >= day(year.startDate) && d <= day(year.endDate);
};

// Which gradebook row should an edit touch?
//   rows           the existing rows for ONE (student, subject, class)
//   activeYearId   the school's active academic year id (null when it has none)
// Returns { action: "use" | "claim" | "create", row? }
//  - a row of the active year is used
//  - an old row from before academic years existed (no year) is CLAIMED by the active year the first
//    time it is edited (so existing data keeps working)
//  - otherwise a new row is created for the active year: a new year starts a fresh gradebook and a
//    closed year's rows are never touched
export const resolveGradeRow = (rows, activeYearId) => {
  const active = activeYearId ? String(activeYearId) : null;
  const exact = rows.find((r) => (r.academicYearId ? String(r.academicYearId) : null) === active);
  if (exact) return { action: "use", row: exact };
  if (active) {
    const legacy = rows.find((r) => !r.academicYearId);
    if (legacy) return { action: "claim", row: legacy };
  }
  return { action: "create" };
};
