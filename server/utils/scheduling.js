// Pure scheduling rules (no database): time parsing, period validation and
// conflict detection for the timetable and the examination schedule.
// The controllers call these on the SERVER for every change, so a client can
// never save a conflicting schedule.

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// "08:30" -> 510, anything invalid -> null
export const toMinutes = (value) => {
  if (typeof value !== "string" || !TIME_RE.test(value)) return null;
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};

// Half-open intervals: 08:00-09:00 and 09:00-10:00 do NOT overlap.
export const intervalsOverlap = (aStart, aEnd, bStart, bEnd) => aStart < bEnd && bStart < aEnd;

export const validateWorkingDays = (days) => {
  if (!Array.isArray(days) || days.length === 0) return ["Choose at least one working day"];
  const errors = [];
  if (days.some((d) => !DAYS.includes(d))) errors.push(`Working days must be among: ${DAYS.join(", ")}`);
  if (new Set(days).size !== days.length) errors.push("Working days must not repeat");
  return errors;
};

// periods: [{ name, startTime, endTime, isBreak }]
// hours:   { dayStart: "07:00", dayEnd: "17:00" } (school working hours)
export const validatePeriods = (periods, hours = {}) => {
  if (!Array.isArray(periods) || periods.length === 0) return ["Add at least one period"];
  const errors = [];
  const dayStart = toMinutes(hours.dayStart ?? "00:00");
  const dayEnd = toMinutes(hours.dayEnd ?? "23:59");
  if (dayStart === null || dayEnd === null || dayStart >= dayEnd) errors.push("School working hours are invalid");

  const parsed = [];
  const names = new Set();
  periods.forEach((p, i) => {
    const label = p?.name ? `"${p.name}"` : `#${i + 1}`;
    if (!p || typeof p.name !== "string" || !p.name.trim()) errors.push(`Period ${label} needs a name`);
    else if (names.has(p.name.trim().toLowerCase())) errors.push(`Period name ${label} is used twice`);
    else names.add(p.name.trim().toLowerCase());

    const s = toMinutes(p?.startTime);
    const e = toMinutes(p?.endTime);
    if (s === null || e === null) return errors.push(`Period ${label} needs valid HH:MM start and end times`);
    if (s >= e) return errors.push(`Period ${label} must end after it starts`);
    if (dayStart !== null && dayEnd !== null && (s < dayStart || e > dayEnd)) {
      errors.push(`Period ${label} is outside the school's working hours`);
    }
    parsed.push({ label, s, e });
  });

  for (let i = 0; i < parsed.length; i++) {
    for (let j = i + 1; j < parsed.length; j++) {
      if (intervalsOverlap(parsed[i].s, parsed[i].e, parsed[j].s, parsed[j].e)) {
        errors.push(`Periods ${parsed[i].label} and ${parsed[j].label} overlap`);
      }
    }
  }
  return errors;
};

const same = (a, b) => a !== undefined && a !== null && b !== undefined && b !== null && String(a) === String(b);
const sameRoom = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// Timetable: one slot = (day, period). Returns the conflicts a NEW entry would cause
// with entries already in that slot. `existing` should already exclude the entry being edited.
export const findSlotConflicts = (candidate, existing) => {
  const conflicts = [];
  for (const e of existing) {
    if (e.day !== candidate.day || String(e.periodId) !== String(candidate.periodId)) continue;
    if (same(e.classId, candidate.classId)) conflicts.push({ type: "class", with: e });
    if (same(e.teacherId, candidate.teacherId)) conflicts.push({ type: "teacher", with: e });
    if (sameRoom(e.room, candidate.room)) conflicts.push({ type: "room", with: e });
  }
  return conflicts;
};

// Examinations: same calendar date, overlapping time, same class / teacher / room.
// candidate/existing: { date: "YYYY-MM-DD", startTime, endTime, classId, teacherId, room }
export const findExamConflicts = (candidate, existing) => {
  const cs = toMinutes(candidate.startTime);
  const ce = toMinutes(candidate.endTime);
  const conflicts = [];
  for (const e of existing) {
    if (e.date !== candidate.date) continue;
    const es = toMinutes(e.startTime);
    const ee = toMinutes(e.endTime);
    if (!intervalsOverlap(cs, ce, es, ee)) continue;
    if (same(e.classId, candidate.classId)) conflicts.push({ type: "class", with: e });
    if (same(e.teacherId, candidate.teacherId)) conflicts.push({ type: "teacher", with: e });
    if (sameRoom(e.room, candidate.room)) conflicts.push({ type: "room", with: e });
  }
  return conflicts;
};

export const describeConflicts = (conflicts) => {
  const labels = { class: "the class", teacher: "the teacher", room: "the room" };
  return [...new Set(conflicts.map((c) => labels[c.type]))].join(", ");
};
