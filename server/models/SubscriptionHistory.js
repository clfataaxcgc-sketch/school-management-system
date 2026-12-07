import mongoose from "mongoose";

// Append-only log of every subscription change.
const subscriptionHistorySchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: "SchoolSubscription", required: true },
    previousPlanId: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", default: null },
    newPlanId: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", default: null },
    action: {
      type: String,
      required: true,
      enum: [
        "trial_started", "activated", "renewed", "upgraded", "downgrade_scheduled",
        "downgraded", "cancelled", "expired", "manual_change", "payment_failed", "suspended", "resumed",
      ],
    },
    // A user id, or null when the system itself made the change (webhook, expiry).
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    changedByType: { type: String, enum: ["school_admin", "platform_owner", "system", "webhook"], required: true },
    previousStatus: { type: String, default: null },
    newStatus: { type: String, default: null },
    note: { type: String, trim: true, maxlength: 500, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

subscriptionHistorySchema.index({ schoolId: 1, createdAt: -1 });

export default mongoose.model("SubscriptionHistory", subscriptionHistorySchema);
