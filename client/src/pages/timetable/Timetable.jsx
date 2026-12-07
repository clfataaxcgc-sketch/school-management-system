import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { FiPlus, FiPrinter, FiTrash2 } from "react-icons/fi";
import timetableService from "../../services/timetableService.js";
import academicYearService from "../../services/academicYearService.js";
import classService from "../../services/classService.js";
import subjectService from "../../services/subjectService.js";
import teacherService from "../../services/teacherService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import Modal from "../../components/common/Modal.jsx";
import ConfirmDialog from "../../components/common/ConfirmDialog.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import LoadingSkeleton from "../../components/ui/LoadingSkeleton.jsx";

const DAY_LABELS = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const ALL_DAYS = Object.keys(DAY_LABELS);
const teacherName = (t) => (t?.user ? `${t.user.firstName} ${t.user.lastName}` : t?.employeeId || "—");

// ---- timetable setup (days, hours, periods, breaks) --------------------------------
function SetupModal({ timetable, years, onClose, onSaved }) {
  const [form, setForm] = useState(
    timetable
      ? { name: timetable.name, academicYearId: timetable.academicYearId?._id || timetable.academicYearId, workingDays: timetable.workingDays, dayStart: timetable.dayStart, dayEnd: timetable.dayEnd, periods: timetable.periods.map((p) => ({ _id: p._id, name: p.name, startTime: p.startTime, endTime: p.endTime, isBreak: p.isBreak })) }
      : { name: "Weekly timetable", academicYearId: years[0]?._id || "", workingDays: ["mon", "tue", "wed", "thu", "fri"], dayStart: "07:00", dayEnd: "15:00", periods: [{ name: "Period 1", startTime: "08:00", endTime: "08:45", isBreak: false }] }
  );
  const [saving, setSaving] = useState(false);
  const setPeriod = (i, patch) => setForm((f) => ({ ...f, periods: f.periods.map((p, idx) => (idx === i ? { ...p, ...patch } : p)) }));
  const toggleDay = (d) => setForm((f) => ({ ...f, workingDays: f.workingDays.includes(d) ? f.workingDays.filter((x) => x !== d) : [...f.workingDays, d] }));

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (timetable) await timetableService.update(timetable._id, form);
      else await timetableService.create(form);
      toast.success("Timetable saved");
      onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={timetable ? "Edit timetable setup" : "New timetable"} widthClass="max-w-3xl">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="form-control"><span className="label-text mb-1">Name</span>
            <input className="input input-bordered" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
          <label className="form-control"><span className="label-text mb-1">Academic year</span>
            <select className="select select-bordered" value={form.academicYearId} disabled={!!timetable} onChange={(e) => setForm({ ...form, academicYearId: e.target.value })} required>
              {years.map((y) => <option key={y._id} value={y._id}>{y.name}</option>)}
            </select></label>
          <label className="form-control"><span className="label-text mb-1">School starts</span>
            <input type="time" className="input input-bordered" value={form.dayStart} onChange={(e) => setForm({ ...form, dayStart: e.target.value })} required /></label>
          <label className="form-control"><span className="label-text mb-1">School ends</span>
            <input type="time" className="input input-bordered" value={form.dayEnd} onChange={(e) => setForm({ ...form, dayEnd: e.target.value })} required /></label>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Working days</legend>
          <div className="flex flex-wrap gap-3">
            {ALL_DAYS.map((d) => (
              <label key={d} className="label cursor-pointer gap-2 py-0">
                <input type="checkbox" className="checkbox checkbox-sm" checked={form.workingDays.includes(d)} onChange={() => toggleDay(d)} />
                <span className="label-text">{DAY_LABELS[d].slice(0, 3)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold">Periods and breaks</legend>
          {form.periods.map((p, i) => (
            <div key={p._id || i} className="grid items-center gap-2 sm:grid-cols-[1.2fr_1fr_1fr_auto_auto]">
              <input aria-label="Period name" className="input input-bordered input-sm" value={p.name} onChange={(e) => setPeriod(i, { name: e.target.value })} required />
              <input aria-label="Start" type="time" className="input input-bordered input-sm" value={p.startTime} onChange={(e) => setPeriod(i, { startTime: e.target.value })} required />
              <input aria-label="End" type="time" className="input input-bordered input-sm" value={p.endTime} onChange={(e) => setPeriod(i, { endTime: e.target.value })} required />
              <label className="label cursor-pointer gap-1 py-0"><input type="checkbox" className="checkbox checkbox-xs" checked={p.isBreak} onChange={(e) => setPeriod(i, { isBreak: e.target.checked })} /><span className="label-text text-xs">Break</span></label>
              <button type="button" className="btn btn-ghost btn-xs text-error" aria-label="Remove period" onClick={() => setForm({ ...form, periods: form.periods.filter((_, idx) => idx !== i) })}><FiTrash2 /></button>
            </div>
          ))}
          <button type="button" className="btn btn-outline btn-xs" onClick={() => setForm({ ...form, periods: [...form.periods, { name: `Period ${form.periods.length + 1}`, startTime: "", endTime: "", isBreak: false }] })}><FiPlus /> Add period</button>
        </fieldset>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---- one lesson ---------------------------------------------------------------------------
function LessonModal({ slot, entry, timetableId, lookups, onClose, onSaved }) {
  const [form, setForm] = useState({
    classId: entry?.classId?._id || "", subjectId: entry?.subjectId?._id || "", teacherId: entry?.teacherId?._id || "", room: entry?.room || "",
  });
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = { ...form, day: slot.day, periodId: slot.periodId };
      if (entry) await timetableService.updateEntry(timetableId, entry._id, body);
      else await timetableService.addEntry(timetableId, body);
      onSaved();
    } catch (err) {
      toast.error(err.message); // the server explains conflicts (class / teacher / room)
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    try {
      await timetableService.removeEntry(timetableId, entry._id);
      onSaved();
    } catch (err) {
      toast.error(err.message);
    }
  };
  const select = (key, label, options) => (
    <label className="form-control"><span className="label-text mb-1">{label}</span>
      <select className="select select-bordered" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} required>
        <option value="">Choose…</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select></label>
  );

  return (
    <Modal open onClose={onClose} title={`${DAY_LABELS[slot.day]} · ${slot.periodName}`}>
      <form onSubmit={save} className="space-y-3">
        {select("classId", "Class", lookups.classes.map((c) => ({ id: c._id, label: c.name })))}
        {select("subjectId", "Subject", lookups.subjects.map((s) => ({ id: s._id, label: s.name })))}
        {select("teacherId", "Teacher", lookups.teachers.map((t) => ({ id: t._id, label: teacherName(t) })))}
        <label className="form-control"><span className="label-text mb-1">Room (optional)</span>
          <input className="input input-bordered" maxLength={40} value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} /></label>
        <div className="flex justify-between gap-2 pt-2">
          {entry ? <button type="button" className="btn btn-ghost btn-sm text-error" onClick={() => setConfirmDelete(true)}>Remove lesson</button> : <span />}
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary btn-sm" disabled={saving}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Save lesson"}</button>
          </div>
        </div>
      </form>
      <ConfirmDialog open={confirmDelete} title="Remove this lesson?" message="It disappears from the timetable." onConfirm={remove} onCancel={() => setConfirmDelete(false)} confirmLabel="Remove" />
    </Modal>
  );
}

export default function Timetable() {
  const { role } = useAuth();
  const isAdmin = role === "admin";
  const staff = isAdmin || role === "teacher";

  const [list, setList] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [data, setData] = useState(null); // { timetable, entries }
  const [error, setError] = useState("");
  const [years, setYears] = useState([]);
  const [lookups, setLookups] = useState({ classes: [], subjects: [], teachers: [] });
  const [filter, setFilter] = useState({ classId: "", teacherId: "", room: "", mine: false });
  const [setup, setSetup] = useState(undefined); // undefined closed, null new, object edit
  const [lesson, setLesson] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const loadList = useCallback(() => {
    timetableService.list().then((res) => {
      setList(res.timetables);
      setSelectedId((cur) => cur || res.timetables[0]?._id || "");
    }).catch((e) => setError(e.message));
  }, []);
  useEffect(loadList, [loadList]);

  useEffect(() => {
    if (!staff) return;
    classService.list().then((r) => setLookups((l) => ({ ...l, classes: r.classes }))).catch(() => {});
    if (isAdmin) {
      subjectService.list().then((r) => setLookups((l) => ({ ...l, subjects: r.subjects }))).catch(() => {});
      teacherService.list({ limit: 100 }).then((r) => setLookups((l) => ({ ...l, teachers: r.teachers }))).catch(() => {});
      academicYearService.list().then((r) => setYears(r.years.filter((y) => y.status !== "closed"))).catch(() => {});
    }
  }, [staff, isAdmin]);

  const loadTimetable = useCallback(() => {
    if (!selectedId) { setData(null); return; }
    const params = {};
    if (staff) {
      if (filter.classId) params.classId = filter.classId;
      if (filter.teacherId) params.teacherId = filter.teacherId;
      if (filter.room) params.room = filter.room;
      if (filter.mine) params.mine = true;
    }
    timetableService.get(selectedId, params).then(setData).catch((e) => setError(e.message));
  }, [selectedId, filter, staff]);
  useEffect(loadTimetable, [loadTimetable]);

  const entriesBySlot = useMemo(() => {
    const map = {};
    (data?.entries || []).forEach((e) => { (map[`${e.day}|${e.periodId}`] ||= []).push(e); });
    return map;
  }, [data]);

  const afterChange = () => { setLesson(null); loadTimetable(); };
  const togglePublish = async () => {
    try {
      if (data.timetable.status === "published") await timetableService.unpublish(selectedId);
      else await timetableService.publish(selectedId);
      toast.success("Updated");
      loadTimetable(); loadList();
    } catch (err) { toast.error(err.message); }
  };
  const deleteTimetable = async () => {
    try {
      await timetableService.remove(selectedId);
      setConfirm(null); setSelectedId(""); setData(null); loadList();
    } catch (err) { toast.error(err.message); setConfirm(null); }
  };

  if (error) return <ErrorState message={error} onRetry={() => { setError(""); loadList(); }} />;
  if (!list) return <LoadingSkeleton rows={6} />;

  const t = data?.timetable;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div><h1 className="mb-1 text-2xl font-bold">Timetable</h1><p className="opacity-70">Weekly lessons, periods and breaks</p></div>
        <div className="flex flex-wrap gap-2">
          {list.length > 0 && <button className="btn btn-outline btn-sm" onClick={() => window.print()}><FiPrinter /> Print</button>}
          {isAdmin && <button className="btn btn-primary btn-sm" onClick={() => setSetup(null)} disabled={years.length === 0} title={years.length === 0 ? "Create an academic year first" : ""}><FiPlus /> New timetable</button>}
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState title="No timetable yet" description={isAdmin ? "Create an academic year, then a timetable for it." : "Your school has not published a timetable yet."} />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3 print:hidden">
            {list.length > 1 && (
              <select className="select select-bordered select-sm" value={selectedId} onChange={(e) => setSelectedId(e.target.value)} aria-label="Timetable">
                {list.map((x) => <option key={x._id} value={x._id}>{x.name} ({x.academicYearId?.name})</option>)}
              </select>
            )}
            {staff && (
              <>
                <select className="select select-bordered select-sm" value={filter.classId} onChange={(e) => setFilter({ ...filter, classId: e.target.value })} aria-label="Filter by class">
                  <option value="">All classes</option>{lookups.classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                </select>
                {isAdmin && (
                  <select className="select select-bordered select-sm" value={filter.teacherId} onChange={(e) => setFilter({ ...filter, teacherId: e.target.value })} aria-label="Filter by teacher">
                    <option value="">All teachers</option>{lookups.teachers.map((x) => <option key={x._id} value={x._id}>{teacherName(x)}</option>)}
                  </select>
                )}
                <input className="input input-bordered input-sm w-32" placeholder="Room" value={filter.room} onChange={(e) => setFilter({ ...filter, room: e.target.value })} aria-label="Filter by room" />
                {role === "teacher" && <label className="label cursor-pointer gap-2"><input type="checkbox" className="checkbox checkbox-sm" checked={filter.mine} onChange={(e) => setFilter({ ...filter, mine: e.target.checked })} /><span className="label-text">My lessons only</span></label>}
              </>
            )}
            {isAdmin && t && (
              <div className="ml-auto flex flex-wrap gap-2">
                <span className={`badge ${t.status === "published" ? "badge-success" : "badge-warning"}`}>{t.status}</span>
                <button className="btn btn-outline btn-xs" onClick={() => setSetup(t)}>Edit setup</button>
                <button className="btn btn-outline btn-xs" onClick={togglePublish}>{t.status === "published" ? "Unpublish" : "Publish"}</button>
                <button className="btn btn-ghost btn-xs text-error" onClick={() => setConfirm(true)}>Delete</button>
              </div>
            )}
          </div>

          {!t ? <LoadingSkeleton rows={5} /> : (
            <div className="card bg-base-100 shadow">
              <div className="card-body p-3 sm:p-5">
                <h2 className="hidden font-bold print:block">{t.name}</h2>
                <div className="table-scroll">
                  <table className="table table-sm border border-base-300 text-center">
                    <thead>
                      <tr><th className="w-28 text-left">Period</th>{t.workingDays.map((d) => <th key={d}>{DAY_LABELS[d]}</th>)}</tr>
                    </thead>
                    <tbody>
                      {t.periods.map((p) => (
                        <tr key={p._id} className={p.isBreak ? "bg-base-200" : ""}>
                          <td className="text-left align-top"><div className="font-semibold">{p.name}</div><div className="text-xs opacity-60">{p.startTime}–{p.endTime}</div></td>
                          {p.isBreak ? (
                            <td colSpan={t.workingDays.length} className="text-xs uppercase tracking-wide opacity-60">Break</td>
                          ) : t.workingDays.map((d) => {
                            const cell = entriesBySlot[`${d}|${p._id}`] || [];
                            return (
                              <td key={d} className="min-w-[9rem] align-top">
                                {cell.map((e) => (
                                  <button key={e._id} type="button" disabled={!isAdmin} onClick={() => setLesson({ slot: { day: d, periodId: p._id, periodName: p.name }, entry: e })}
                                    className="mb-1 block w-full rounded-lg bg-primary/10 p-1.5 text-left text-xs hover:bg-primary/20 disabled:cursor-default">
                                    <span className="font-semibold">{e.subjectId?.name}</span>
                                    <span className="block opacity-70">{e.classId?.name} · {teacherName(e.teacherId)}</span>
                                    {e.room && <span className="block opacity-60">Room {e.room}</span>}
                                  </button>
                                ))}
                                {isAdmin && (
                                  <button type="button" className="btn btn-ghost btn-xs w-full print:hidden" aria-label={`Add lesson ${DAY_LABELS[d]} ${p.name}`}
                                    onClick={() => setLesson({ slot: { day: d, periodId: p._id, periodName: p.name }, entry: null })}><FiPlus /></button>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {setup !== undefined && <SetupModal timetable={setup} years={years} onClose={() => setSetup(undefined)} onSaved={() => { setSetup(undefined); loadList(); loadTimetable(); }} />}
      {lesson && <LessonModal slot={lesson.slot} entry={lesson.entry} timetableId={selectedId} lookups={lookups} onClose={() => setLesson(null)} onSaved={afterChange} />}
      <ConfirmDialog open={!!confirm} title="Delete this timetable?" message="All of its lessons are deleted. Unpublish it first if it is published." onConfirm={deleteTimetable} onCancel={() => setConfirm(null)} confirmLabel="Delete" />
    </div>
  );
}
