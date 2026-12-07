# Examination guide

Status: IMPLEMENTED (backend + React pages under `/<role>/exams`). Professional and Enterprise plans (`exams` feature). Pure scoring/conflict rules are unit-tested; HTTP behaviour has integration tests that were not executed here.

## Model
`Exam` (year, optional term, class, `published` = schedule visible, `resultsPublished`, `rankingEnabled`) -> `ExamPaper` (subject, teacher, date, start/end, duration, room, max/pass marks; one per subject) -> `ExamResult` (raw marks or `absent`; totals, %, grade, pass/fail and rank are **calculated on read**, never stored).

## Workflow
1. admin creates the exam (class + year, optional term) -> adds papers -> publishes the schedule
2. admin or the **paper's teacher** enters marks (`PUT /api/exams/:id/papers/:paperId/results`)
3. admin publishes results (refused while marks are missing unless `force`), students/parents then see their own report
4. after publication only the admin can correct marks; each correction is written to the audit log

## Rules
* schedule: valid date/time, end after start, inside the academic year (and the term), `passMarks <= maxMarks`
* conflicts across the whole school on the same date with overlapping time: same class, teacher or room -> `409 SCHEDULE_CONFLICT`
* marks: number between 0 and the maximum, or absent; students must belong to the exam's class
* grade letters use the same scale as the gradebook (`letterFromPercentage`), absent = 0 and a fail, a missing mark = "incomplete" (not ranked)
* ranking: competition ranking (1,2,2,4) among complete students, when `rankingEnabled`
* exam with results cannot be deleted; a paper with marks cannot change its marks scheme or be removed
* closed academic year: everything read-only (`ACADEMIC_YEAR_CLOSED`)

## Reports
* class performance: `GET /api/exams/:id/report` (admin / exam teachers): per student total, %, grade, status, rank; per subject entered/absent/average/highest/lowest/pass rate; class pass rate and average
* individual: `GET /api/exams/:id/students/:studentId/report` (admin/teachers any student; a student only `my-report`; a parent only their child; students/parents only after results are published)

Not built: fee records (there is no fee module in this project).
