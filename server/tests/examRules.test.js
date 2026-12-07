import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { validatePaper, validateMarkEntry, scorePaper, scoreStudent, rankStudents, paperStatistics, durationMinutes } from "../utils/examRules.js";
import { validateYear, overlapsAnyYear, isYearWritable, dateInYear } from "../utils/academicYearRules.js";
import { computeGradeSummary, letterFromPercentage } from "../utils/gradeCalculations.js";

const paper = (id, max = 100, pass = 40) => ({ _id: id, subjectId: `s${id}`, maxMarks: max, passMarks: pass });

describe("exam paper validation", () => {
  const ok = { date: "2026-06-01", startTime: "09:00", endTime: "11:00", maxMarks: 100, passMarks: 40 };
  test("valid paper", () => { assert.deepEqual(validatePaper(ok), []); assert.equal(durationMinutes("09:00", "11:00"), 120); });
  test("invalid schedules and marks are rejected", () => {
    assert.ok(validatePaper({ ...ok, endTime: "08:00" }).length);
    assert.ok(validatePaper({ ...ok, date: "01/06/2026" }).length);
    assert.ok(validatePaper({ ...ok, maxMarks: 0 }).length);
    assert.ok(validatePaper({ ...ok, passMarks: 101 }).length);
    assert.ok(validatePaper({ ...ok, passMarks: -1 }).length);
  });
});

describe("marks entry", () => {
  test("marks must be between 0 and the maximum", () => {
    assert.equal(validateMarkEntry({ marks: 50 }, 100), null);
    assert.equal(validateMarkEntry({ marks: 0 }, 100), null);
    assert.equal(validateMarkEntry({ marks: 100 }, 100), null);
    assert.ok(validateMarkEntry({ marks: 101 }, 100));
    assert.ok(validateMarkEntry({ marks: -1 }, 100));
    assert.ok(validateMarkEntry({ marks: "50" }, 100));
    assert.ok(validateMarkEntry({}, 100));
  });
  test("absent needs no marks", () => assert.equal(validateMarkEntry({ absent: true }, 100), null));
});

describe("scoring, pass/fail and grades", () => {
  test("paper score: percentage, letter and pass mark", () => {
    assert.deepEqual(scorePaper(paper(1), { marks: 90 }), { entered: true, absent: false, marks: 90, maxMarks: 100, percentage: 90, grade: "A", passed: true });
    assert.equal(scorePaper(paper(1), { marks: 39 }).passed, false);
    assert.equal(scorePaper(paper(1), { marks: 40 }).passed, true);
    assert.equal(scorePaper(paper(1), { absent: true }).passed, false);
    assert.equal(scorePaper(paper(1), undefined).entered, false);
  });
  test("student totals: sum, percentage, grade, pass", () => {
    const papers = [paper(1), paper(2, 50, 20)];
    const s = scoreStudent(papers, { 1: { marks: 80 }, 2: { marks: 40 } });
    assert.equal(s.totalMarks, 120);
    assert.equal(s.totalMax, 150);
    assert.equal(s.percentage, 80);
    assert.equal(s.grade, "B");
    assert.equal(s.status, "pass");
  });
  test("failing one paper fails the student; a missing paper makes it incomplete", () => {
    const papers = [paper(1), paper(2)];
    assert.equal(scoreStudent(papers, { 1: { marks: 90 }, 2: { marks: 10 } }).status, "fail");
    assert.equal(scoreStudent(papers, { 1: { marks: 90 } }).status, "incomplete");
  });
  test("the exam letter scale matches the gradebook letter scale", () => {
    for (const pct of [95, 90, 89.9, 80, 70, 60, 59.9, 0]) {
      assert.equal(letterFromPercentage(pct), computeGradeSummary({ final: { score: pct, maxScore: 100 } }).letter);
    }
  });
});

describe("ranking and statistics", () => {
  test("competition ranking with ties; incomplete students are not ranked", () => {
    const rows = [
      { studentId: "a", complete: true, percentage: 90, totalMarks: 90 },
      { studentId: "b", complete: true, percentage: 80, totalMarks: 80 },
      { studentId: "c", complete: true, percentage: 80, totalMarks: 80 },
      { studentId: "d", complete: true, percentage: 70, totalMarks: 70 },
      { studentId: "e", complete: false, percentage: 99, totalMarks: 99 },
    ];
    const ranks = Object.fromEntries(rankStudents(rows).map((r) => [r.studentId, r.rank]));
    assert.deepEqual(ranks, { a: 1, b: 2, c: 2, d: 4, e: null });
  });
  test("paper statistics ignore absentees for average and pass rate", () => {
    const stats = paperStatistics(paper(1), [{ marks: 80 }, { marks: 30 }, { absent: true, marks: 0 }]);
    assert.deepEqual(stats, { entered: 3, absent: 1, average: 55, highest: 80, lowest: 30, passRate: 50 });
  });
});

describe("academic years", () => {
  const year = { startDate: "2026-09-01", endDate: "2027-06-30", terms: [{ name: "T1", startDate: "2026-09-01", endDate: "2026-12-20" }, { name: "T2", startDate: "2027-01-10", endDate: "2027-06-30" }] };
  test("a valid year with ordered terms", () => assert.deepEqual(validateYear(year), []));
  test("end before start, overlapping terms and terms outside the year are rejected", () => {
    assert.ok(validateYear({ ...year, endDate: "2026-08-01" }).length);
    assert.ok(validateYear({ ...year, terms: [{ name: "A", startDate: "2026-09-01", endDate: "2026-12-01" }, { name: "B", startDate: "2026-11-01", endDate: "2027-01-01" }] }).some((e) => /overlap/.test(e)));
    assert.ok(validateYear({ ...year, terms: [{ name: "A", startDate: "2026-08-01", endDate: "2026-12-01" }] }).some((e) => /inside/.test(e)));
    assert.ok(validateYear({ ...year, terms: [{ name: "A", startDate: "2026-09-01", endDate: "2026-10-01" }, { name: "a", startDate: "2026-10-02", endDate: "2026-11-01" }] }).length);
  });
  test("years of the same school may not overlap", () => {
    const others = [{ startDate: "2025-09-01", endDate: "2026-06-30" }];
    assert.equal(overlapsAnyYear(year, others), null);
    assert.ok(overlapsAnyYear({ startDate: "2026-06-01", endDate: "2026-12-01" }, others));
  });
  test("closed years are read-only; date membership", () => {
    assert.equal(isYearWritable({ status: "closed" }), false);
    assert.equal(isYearWritable({ status: "active" }), true);
    assert.equal(isYearWritable(null), false);
    assert.equal(dateInYear("2026-10-01", year), true);
    assert.equal(dateInYear("2028-01-01", year), false);
  });
});

import { resolveGradeRow } from "../utils/academicYearRules.js";
describe("gradebook rows and academic years", () => {
  const Y1 = "year1", Y2 = "year2";
  test("the active year's row is used", () => {
    const rows = [{ academicYearId: Y1 }, { academicYearId: Y2, id: "cur" }];
    assert.equal(resolveGradeRow(rows, Y2).row.id, "cur");
    assert.equal(resolveGradeRow(rows, Y2).action, "use");
  });
  test("an old row without a year is claimed by the active year", () => {
    const legacy = { academicYearId: null };
    assert.deepEqual(resolveGradeRow([legacy], Y1), { action: "claim", row: legacy });
  });
  test("a new year starts a fresh gradebook; the closed year's row is never returned", () => {
    assert.deepEqual(resolveGradeRow([{ academicYearId: Y1 }], Y2), { action: "create" });
  });
  test("a legacy row is not claimed by a year when it already has a row for that year", () => {
    const rows = [{ academicYearId: null }, { academicYearId: Y1, id: "y1" }];
    assert.equal(resolveGradeRow(rows, Y1).row.id, "y1");
  });
  test("a school with no academic year keeps using its un-yeared rows", () => {
    const legacy = { academicYearId: null };
    assert.deepEqual(resolveGradeRow([legacy], null), { action: "use", row: legacy });
    assert.deepEqual(resolveGradeRow([], null), { action: "create" });
  });
});
