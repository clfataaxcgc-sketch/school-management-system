import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  toMinutes, intervalsOverlap, validatePeriods, validateWorkingDays, findSlotConflicts, findExamConflicts, describeConflicts,
} from "../utils/scheduling.js";

describe("time helpers", () => {
  test("toMinutes accepts only strict HH:MM", () => {
    assert.equal(toMinutes("08:30"), 510);
    assert.equal(toMinutes("24:00"), null);
    assert.equal(toMinutes("8:30"), null);
    assert.equal(toMinutes("08:60"), null);
    assert.equal(toMinutes(830), null);
  });
  test("back-to-back intervals do not overlap, partial overlaps do", () => {
    assert.equal(intervalsOverlap(480, 540, 540, 600), false);
    assert.equal(intervalsOverlap(480, 541, 540, 600), true);
    assert.equal(intervalsOverlap(480, 600, 500, 520), true);
  });
});

describe("period and working-day validation", () => {
  const hours = { dayStart: "07:00", dayEnd: "15:00" };
  const ok = [
    { name: "P1", startTime: "08:00", endTime: "08:45" },
    { name: "Break", startTime: "08:45", endTime: "09:00", isBreak: true },
    { name: "P2", startTime: "09:00", endTime: "09:45" },
  ];
  test("a valid day passes", () => assert.deepEqual(validatePeriods(ok, hours), []));
  test("rejects invalid intervals", () => {
    assert.ok(validatePeriods([{ name: "A", startTime: "09:00", endTime: "08:00" }], hours).length);
    assert.ok(validatePeriods([{ name: "A", startTime: "9am", endTime: "10:00" }], hours).length);
  });
  test("rejects overlapping periods", () => {
    const errs = validatePeriods([{ name: "A", startTime: "08:00", endTime: "09:00" }, { name: "B", startTime: "08:30", endTime: "09:30" }], hours);
    assert.ok(errs.some((e) => /overlap/.test(e)));
  });
  test("rejects periods outside school working hours", () => {
    assert.ok(validatePeriods([{ name: "Early", startTime: "06:00", endTime: "06:45" }], hours).some((e) => /outside/.test(e)));
    assert.ok(validatePeriods([{ name: "Late", startTime: "14:30", endTime: "15:30" }], hours).some((e) => /outside/.test(e)));
  });
  test("rejects duplicate names and an empty list", () => {
    assert.ok(validatePeriods([{ name: "A", startTime: "08:00", endTime: "09:00" }, { name: "a", startTime: "09:00", endTime: "10:00" }], hours).length);
    assert.ok(validatePeriods([], hours).length);
  });
  test("working days", () => {
    assert.deepEqual(validateWorkingDays(["mon", "tue"]), []);
    assert.ok(validateWorkingDays([]).length);
    assert.ok(validateWorkingDays(["mon", "mon"]).length);
    assert.ok(validateWorkingDays(["funday"]).length);
  });
});

describe("timetable slot conflicts", () => {
  const existing = [{ day: "mon", periodId: "p1", classId: "c1", teacherId: "t1", room: "R1" }];
  test("same teacher, class or room in the same slot conflicts", () => {
    assert.deepEqual(findSlotConflicts({ day: "mon", periodId: "p1", classId: "c2", teacherId: "t1", room: "R2" }, existing).map((c) => c.type), ["teacher"]);
    assert.deepEqual(findSlotConflicts({ day: "mon", periodId: "p1", classId: "c1", teacherId: "t2", room: "R2" }, existing).map((c) => c.type), ["class"]);
    assert.deepEqual(findSlotConflicts({ day: "mon", periodId: "p1", classId: "c2", teacherId: "t2", room: " r1 " }, existing).map((c) => c.type), ["room"]);
  });
  test("a different day or period never conflicts", () => {
    assert.deepEqual(findSlotConflicts({ day: "tue", periodId: "p1", classId: "c1", teacherId: "t1", room: "R1" }, existing), []);
    assert.deepEqual(findSlotConflicts({ day: "mon", periodId: "p2", classId: "c1", teacherId: "t1", room: "R1" }, existing), []);
  });
  test("an empty room never conflicts", () => {
    assert.deepEqual(findSlotConflicts({ day: "mon", periodId: "p1", classId: "c2", teacherId: "t2", room: "" }, [{ ...existing[0], room: "" }]), []);
  });
});

describe("examination schedule conflicts", () => {
  const existing = [{ date: "2026-06-01", startTime: "09:00", endTime: "11:00", classId: "c1", teacherId: "t1", room: "Hall" }];
  const base = { date: "2026-06-01", startTime: "10:00", endTime: "12:00", classId: "c2", teacherId: "t2", room: "Lab" };
  test("overlapping time with same class / teacher / room", () => {
    assert.deepEqual(findExamConflicts({ ...base, classId: "c1" }, existing).map((c) => c.type), ["class"]);
    assert.deepEqual(findExamConflicts({ ...base, teacherId: "t1" }, existing).map((c) => c.type), ["teacher"]);
    assert.deepEqual(findExamConflicts({ ...base, room: "hall" }, existing).map((c) => c.type), ["room"]);
    assert.equal(describeConflicts(findExamConflicts({ ...base, classId: "c1", room: "Hall" }, existing)), "the class, the room");
  });
  test("no conflict when times only touch, or on another date", () => {
    assert.deepEqual(findExamConflicts({ ...base, startTime: "11:00", endTime: "12:00", classId: "c1", teacherId: "t1", room: "Hall" }, existing), []);
    assert.deepEqual(findExamConflicts({ ...base, date: "2026-06-02", classId: "c1" }, existing), []);
  });
});
