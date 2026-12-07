import mongoose from "mongoose";

// Exactly ONE current subscription per school (unique schoolId). Changes are
// recorded in SubscriptionHistory, payments in PaymentTransaction.
const schoolSubscriptionSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, unique: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", required: true, index: true },
    status: {
      type: String,
      enum: ["trialing", "active", "past_due", "cancelled", "expired", "pending_payment", "suspended"],
      required: true,
      index: true,
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    nextBillingDate: { type: Date, default: null },
    paymentStatus: {
      type: String,
      enum: ["trial", "paid", "pending", "failed", "none"],
      default: "none",
    },
    // A downgrade chosen by the school takes effect at the next verified renewal.
    scheduledPlanId: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

schoolSubscriptionSchema.index({ status: 1, endDate: 1 });

export default mongoose.model("SchoolSubscription", schoolSubscriptionSchema);
