import mongoose from "mongoose";

// One lesson: class + subject + teacher (+ room) in a day/period slot.
// The unique indexes are a database-level safety net behind the server-side
// conflict checks: the same class, teacher or room can never be booked twice in one slot,
// even when two requests arrive at the same moment.
const timetableEntrySchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    timetableId: { type: mongoose.Schema.Types.ObjectId, ref: "Timetable", required: true },
    day: { type: String, enum: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], required: true },
    periodId: { type: mongoose.Schema.Types.ObjectId, required: true },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: "Class", required: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "Teacher", required: true },
    room: { type: String, trim: true, maxlength: 40, default: "" },
    roomKey: { type: String, default: "" }, // lower-cased room, for case-insensitive uniqueness
  },
  { timestamps: true }
);

timetableEntrySchema.pre("validate", function setRoomKey(next) {
  this.roomKey = (this.room || "").trim().toLowerCase();
  next();
});

timetableEntrySchema.index({ timetableId: 1, day: 1, periodId: 1, classId: 1 }, { unique: true, name: "class_slot" });
timetableEntrySchema.index({ timetableId: 1, day: 1, periodId: 1, teacherId: 1 }, { unique: true, name: "teacher_slot" });
timetableEntrySchema.index(
  { timetableId: 1, day: 1, periodId: 1, roomKey: 1 },
  { unique: true, partialFilterExpression: { roomKey: { $gt: "" } }, name: "room_slot" }
);
timetableEntrySchema.index({ schoolId: 1, teacherId: 1 });
timetableEntrySchema.index({ schoolId: 1, classId: 1 });

export default mongoose.model("TimetableEntry", timetableEntrySchema);
