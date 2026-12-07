import mongoose from "mongoose";

// A reusable fee template ("Term 1 tuition": tuition + books ...). Optionally tied to a class.
const feeItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  amountMinor: { type: Number, required: true, min: 1 }, // integer cents
});

const feeStructureSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    classId: { type: mongoose.Schema.Types.ObjectId, ref: "Class", default: null },
    items: { type: [feeItemSchema], validate: (v) => v.length > 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

feeStructureSchema.index({ schoolId: 1, academicYearId: 1, name: 1 }, { unique: true });

export default mongoose.model("FeeStructure", feeStructureSchema);
