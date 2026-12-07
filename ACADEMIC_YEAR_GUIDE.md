# Academic years guide

Status: IMPLEMENTED (backend + React page `/admin/academic-years`). Unit tests run; integration tests are written but were not executed (see FINAL_COMPLETION_REPORT.md).

## Model
`AcademicYear { schoolId, name, startDate, endDate, status: draft|active|closed, terms[{name,startDate,endDate}] }`
* unique `{schoolId, name}`; **a partial unique index allows only ONE `active` year per school** (the database enforces it, even for parallel requests).

## Rules (server side, `utils/academicYearRules.js`)
* end after start; terms inside the year, ordered, non-overlapping, unique names
* years of the same school may not overlap (other schools are irrelevant)
* only admins write; every school user can read

## Transitions
| Action | Endpoint | Effect |
|---|---|---|
| activate | `POST /api/academic-years/:id/activate` | the previous active year becomes `closed` (read-only history), nothing is deleted; a failed activation rolls back |
| deactivate | `POST /api/academic-years/:id/deactivate` | `active -> closed` |
| re-activate | same as activate on a closed year | allowed |
| edit | `PUT /:id` | refused for `closed` years; a term used by an exam cannot be removed |
| delete | `DELETE /:id` | only an unused `draft` year |

## Association with other records
* new Attendance, Grade, Assignment and Class records get `academicYearId` = the active year (`null` if none: older data and schools without a year keep working)
* examinations, timetables and results always belong to a year
* **historical protection**: attendance on a date inside a closed year, assignment edits, and everything about exams/timetables of a closed year are refused with `409 ACADEMIC_YEAR_CLOSED`
* LIMITATION: gradebook entries (`Grade`) are one row per student+subject+class and are not split by year, so they are stamped but **not locked**. Use examinations for year-scoped results.
