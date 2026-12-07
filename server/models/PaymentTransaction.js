import mongoose from "mongoose";

// One row per payment attempt. The amount is ALWAYS copied from the plan stored
// in the database when the attempt is created - never from the request.
const paymentTransactionSchema = new mongoose.Schema(
  {
    // For purpose "registration" the school does not exist yet: this is the _id RESERVED for it.
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "SchoolSubscription", required: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", required: true },
    purpose: {
      type: String,
      enum: ["activation", "renewal", "upgrade", "manual", "registration"],
      required: true,
    },
    months: { type: Number, min: 1, max: 24, default: 1 },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, uppercase: true, minlength: 3, maxlength: 3 },
    provider: { type: String, required: true, trim: true }, // "manual", "webhook", ...
    transactionReference: { type: String, required: true, unique: true, trim: true },
    providerTransactionId: { type: String, trim: true },
    status: {
      type: String,
      enum: ["pending", "succeeded", "failed", "cancelled"],
      default: "pending",
      index: true,
    },
    paymentMethod: { type: String, trim: true, default: "" },
    paidAt: { type: Date, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

// A provider transaction id can only ever be attached to one of our transactions.
paymentTransactionSchema.index(
  { provider: 1, providerTransactionId: 1 },
  { unique: true, partialFilterExpression: { providerTransactionId: { $type: "string" } } }
);
// At most ONE open (pending) attempt per school/plan/purpose - double clicks and
// retries return the same attempt instead of creating duplicates.
paymentTransactionSchema.index(
  { schoolId: 1, planId: 1, purpose: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);
paymentTransactionSchema.index({ schoolId: 1, createdAt: -1 });

export default mongoose.model("PaymentTransaction", paymentTransactionSchema);
