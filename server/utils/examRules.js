// Pure examination rules: validation, scoring, grading, ranking and statistics.
import { letterFromPercentage } from "./gradeCalculations.js";
import { toMinutes } from "./scheduling.js";

const round1 = (n) => Math.round(n * 10) / 10;

export const isValidDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

// A paper = one subject's exam in an examination. Returns a list of error strings.
export const validatePaper = ({ date, startTime, endTime, maxMarks, passMarks }) => {
  const errors = [];
  if (!isValidDate(date)) errors.push("date must be YYYY-MM-DD");
  const s = toMinutes(startTime);
  const e = toMinutes(endTime);
  if (s === null || e === null) errors.push("startTime and endTime must be HH:MM");
  else if (s >= e) errors.push("The exam must end after it starts");
  if (typeof maxMarks !== "number" || !Number.isFinite(maxMarks) || maxMarks <= 0) errors.push("maxMarks must be a number greater than 0");
  if (typeof passMarks !== "number" || !Number.isFinite(passMarks) || passMarks < 0) errors.push("passMarks must be a number >= 0");
  else if (typeof maxMarks === "number" && passMarks > maxMarks) errors.push("passMarks cannot exceed maxMarks");
  return errors;
};

export const durationMinutes = (startTime, endTime) => toMinutes(endTime) - toMinutes(startTime);

// Marks entry for one student: either absent, or a number between 0 and maxMarks.
export const validateMarkEntry = ({ marks, absent }, maxMarks) => {
  if (absent === true) return null;
  if (typeof marks !== "number" || !Number.isFinite(marks)) return "marks must be a number (or mark the student absent)";
  if (marks < 0) return "marks cannot be negative";
  if (marks > maxMarks) return `marks cannot exceed the maximum of ${maxMarks}`;
  return null;
};

// Score of one student for one paper. `result` may be undefined (not entered yet).
export const scorePaper = (paper, result) => {
  if (!result) return { entered: false, absent: false, marks: null, maxMarks: paper.maxMarks, percentage: null, grade: null, passed: null };
  if (result.absent) return { entered: true, absent: true, marks: 0, maxMarks: paper.maxMarks, percentage: 0, grade: letterFromPercentage(0), passed: false };
  const percentage = round1((result.marks / paper.maxMarks) * 100);
  return { entered: true, absent: false, marks: result.marks, maxMarks: paper.maxMarks, percentage, grade: letterFromPercentage(percentage), passed: result.marks >= paper.passMarks };
};

// Totals for one student across all papers. Absent counts as 0 marks and a fail;
// a paper with no result yet makes the overall status "incomplete" (not ranked).
export const scoreStudent = (papers, resultsByPaperId) => {
  const subjects = papers.map((paper) => ({ paperId: String(paper._id), subjectId: paper.subjectId, ...scorePaper(paper, resultsByPaperId[String(paper._id)]) }));
  const entered = subjects.filter((s) => s.entered);
  const totalMarks = entered.reduce((sum, s) => sum + s.marks, 0);
  const totalMax = entered.reduce((sum, s) => sum + s.maxMarks, 0);
  const percentage = totalMax > 0 ? round1((totalMarks / totalMax) * 100) : null;
  const complete = papers.length > 0 && entered.length === papers.length;
  let status = "incomplete";
  if (complete) status = subjects.every((s) => s.passed) ? "pass" : "fail";
  return { subjects, totalMarks, totalMax, percentage, grade: letterFromPercentage(percentage), complete, status };
};

// Competition ranking (1, 2, 2, 4): only students whose results are complete are ranked.
export const rankStudents = (rows) => {
  const ranked = rows.filter((r) => r.complete && r.percentage !== null).sort((a, b) => b.percentage - a.percentage || b.totalMarks - a.totalMarks);
  const ranks = new Map();
  ranked.forEach((r, i) => {
    const prev = ranked[i - 1];
    const tie = prev && prev.percentage === r.percentage && prev.totalMarks === r.totalMarks;
    ranks.set(String(r.studentId), tie ? ranks.get(String(prev.studentId)) : i + 1);
  });
  return rows.map((r) => ({ ...r, rank: ranks.get(String(r.studentId)) ?? null }));
};

// Class performance for one paper: only students who sat the paper count towards average/rates.
export const paperStatistics = (paper, results) => {
  const present = results.filter((r) => !r.absent);
  const marks = present.map((r) => r.marks);
  const passed = present.filter((r) => r.marks >= paper.passMarks).length;
  return {
    entered: results.length,
    absent: results.length - present.length,
    average: marks.length ? round1(marks.reduce((a, b) => a + b, 0) / marks.length) : null,
    highest: marks.length ? Math.max(...marks) : null,
    lowest: marks.length ? Math.min(...marks) : null,
    passRate: present.length ? round1((passed / present.length) * 100) : null,
  };
};
