import mongoose from "mongoose";

// A school that asked to register but has NOT (yet) paid. No School, User or subscription exists
// until the payment is verified by the backend (services/registrationService.js). The data is kept
// when a payment fails so the school can retry without typing everything again.
//
// reservedSchoolId / reservedSubscriptionId are the _ids the School and SchoolSubscription will get
// at activation; the payment transaction already points at them.
const pendingRegistrationSchema = new mongoose.Schema(
  {
    schoolName: { type: String, required: true, trim: true, maxlength: 100 },
    schoolEmail: { type: String, required: true, lowercase: true, trim: true },
    schoolAddress: { type: String, trim: true, maxlength: 200 },
    phone: { type: String, trim: true },
    admin: {
      firstName: { type: String, required: true, trim: true, maxlength: 50 },
      lastName: { type: String, required: true, trim: true, maxlength: 50 },
      email: { type: String, required: true, lowercase: true, trim: true },
      phone: { type: String, trim: true },
    },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: "SubscriptionPlan", required: true },
    reservedSchoolId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    reservedSubscriptionId: { type: mongoose.Schema.Types.ObjectId, required: true },
    // pending = waiting for a verified payment (also after failed/cancelled attempts)
    // activating = payment verified, account being created   active = done   cancelled = closed
    status: { type: String, enum: ["pending", "activating", "active", "cancelled"], default: "pending", index: true },
    // true while pending/activating: the unique indexes below only apply to open registrations.
    open: { type: Boolean, default: true },
    // Only a hash of the secret that lets the registering browser pay / check status is stored.
    accessTokenHash: { type: String, required: true, select: false },
    lastPaymentOutcome: { type: String, enum: ["none", "failed", "pending", "mismatch"], default: "none" },
    lastPaymentMessage: { type: String, default: "", maxlength: 300 },
    activationLockUntil: { type: Date, default: null },
    activationError: { type: String, default: "", maxlength: 300 },
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", default: null },
    adminUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    activatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Prevent duplicate open registrations for the same school or admin email.
pendingRegistrationSchema.index({ schoolEmail: 1 }, { unique: true, partialFilterExpression: { open: true } });
pendingRegistrationSchema.index({ "admin.email": 1 }, { unique: true, partialFilterExpression: { open: true } });
pendingRegistrationSchema.index({ createdAt: -1 });

export default mongoose.model("PendingRegistration", pendingRegistrationSchema);
