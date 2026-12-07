import mongoose from "mongoose";

const itemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  amountMinor: { type: Number, required: true, min: 1 },
});

// What one student owes. Amounts are integer minor units (cents). `amountPaidMinor` is changed ONLY
// by atomic $inc operations (see feeController), which is what makes overpaying impossible even when
// two payments arrive at the same time. Status (unpaid/partial/paid/overdue) is calculated, not stored.
const invoiceSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    academicYearId: { type: mongoose.Schema.Types.ObjectId, ref: "AcademicYear", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    structureId: { type: mongoose.Schema.Types.ObjectId, ref: "FeeStructure", default: null },
    number: { type: String, required: true },
    currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
    items: { type: [itemSchema], validate: (v) => v.length > 0 },
    subtotalMinor: { type: Number, required: true, min: 0 },
    discountMinor: { type: Number, default: 0, min: 0 },
    discountReason: { type: String, trim: true, maxlength: 200, default: "" },
    totalMinor: { type: Number, required: true, min: 0 },
    amountPaidMinor: { type: Number, default: 0, min: 0 },
    dueDate: { type: Date, required: true },
    voidedAt: { type: Date, default: null },
    voidReason: { type: String, trim: true, maxlength: 200, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

invoiceSchema.index({ schoolId: 1, number: 1 }, { unique: true });
// Generating invoices from a structure twice never creates a second live invoice for the same student.
invoiceSchema.index(
  { schoolId: 1, studentId: 1, structureId: 1, academicYearId: 1 },
  { unique: true, partialFilterExpression: { structureId: { $type: "objectId" }, voidedAt: null }, name: "one_live_invoice_per_structure" }
);
invoiceSchema.index({ schoolId: 1, studentId: 1 });
invoiceSchema.index({ schoolId: 1, academicYearId: 1, dueDate: 1 });

export default mongoose.model("Invoice", invoiceSchema);
