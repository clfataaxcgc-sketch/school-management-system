# Timetable guide

Status: IMPLEMENTED (backend + React page `/<role>/timetable`, printable). Pure rules are unit-tested; HTTP behaviour is covered by integration tests that were not executed here.

## Model
* `Timetable`: one per school per academic year (unique) with `workingDays`, `dayStart/dayEnd`, `periods[{name,startTime,endTime,isBreak}]`, `status draft|published`
* `TimetableEntry`: `day + periodId + classId + subjectId + teacherId + room`

## Conflict prevention (backend, `utils/scheduling.js` + database)
Refused with `409 SCHEDULE_CONFLICT`: the same **class**, **teacher** or **room** twice in one day/period. Also refused (400): lessons in a break, on a non-working day, unknown period, class/subject/teacher of another school.
Periods: valid `HH:MM`, start before end, no overlaps, inside school hours, unique names.
Safety net: unique indexes (`class_slot`, `teacher_slot`, `room_slot`) stop two simultaneous requests from both succeeding.
Editing the setup cannot orphan lessons (removing a used day/period, or turning a used period into a break, is refused).

## Views and permissions
* admin: create/edit setup, lessons, publish/unpublish, delete (unpublish first)
* teacher: published timetables, filter by class/room, "my lessons"
* student: only the **own class**; parent: only the children's classes (enforced by the server, not the filters)
* drafts are invisible to non-admins; Print button uses the browser print dialog (menus hidden by print CSS)
* class / teacher / room views: filters on the same page (`?classId=&teacherId=&room=`)
