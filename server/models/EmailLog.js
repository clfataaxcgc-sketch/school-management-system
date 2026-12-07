import mongoose from "mongoose";

// One row per email the platform tries to send. Used for delivery monitoring, retries and the
// platform owner's email dashboard. It never holds a readable password: the temporary password of a
// credentials email is kept ENCRYPTED in `secretBox` only until the email is delivered.
const emailLogSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    recipientUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    recipientEmail: { type: String, required: true, lowercase: true, trim: true },
    type: {
      type: String,
      enum: ["account_credentials", "password_reset", "registration_confirmation", "other"],
      required: true,
    },
    role: { type: String, default: "" },
    subject: { type: String, required: true, maxlength: 300 },
    status: { type: String, enum: ["queued", "sent", "failed", "blocked_quota"], default: "queued" },
    attempts: { type: Number, default: 0 },
    lastAttemptAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    lastError: { type: String, default: "", maxlength: 300 }, // sanitised text only
    providerMessageId: { type: String, default: "" },
    // Encrypted pending temporary password (credential emails only). Never selected by default.
    secretBox: { type: String, select: false },
  },
  { timestamps: true }
);

emailLogSchema.index({ schoolId: 1, createdAt: -1 });
emailLogSchema.index({ status: 1, createdAt: -1 });
emailLogSchema.index({ recipientUserId: 1, type: 1, createdAt: -1 });

export default mongoose.model("EmailLog", emailLogSchema);
