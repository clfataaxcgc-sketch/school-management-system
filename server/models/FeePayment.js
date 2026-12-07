import mongoose from "mongoose";

// A payment a school RECEIVED from/for a student (cash, bank transfer ...), recorded by school staff.
// NOT the SaaS subscription payment (that is PaymentTransaction, platform level).
const feePaymentSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: "Invoice", required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    amountMinor: { type: Number, required: true, min: 1 },
    method: { type: String, enum: ["cash", "bank_transfer", "mobile_money", "cheque", "other"], required: true },
    reference: { type: String, trim: true, maxlength: 80, default: "" },
    note: { type: String, trim: true, maxlength: 200, default: "" },
    receiptNumber: { type: String, required: true },
    receivedAt: { type: Date, required: true },
    receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    voidReason: { type: String, trim: true, maxlength: 200, default: "" },
  },
  { timestamps: true }
);

feePaymentSchema.index({ schoolId: 1, receiptNumber: 1 }, { unique: true });
feePaymentSchema.index({ schoolId: 1, invoiceId: 1 });
feePaymentSchema.index({ schoolId: 1, receivedAt: -1 });

export default mongoose.model("FeePayment", feePaymentSchema);
