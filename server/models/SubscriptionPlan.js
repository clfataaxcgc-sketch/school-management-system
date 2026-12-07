import mongoose from "mongoose";
import { FEATURE_KEYS } from "../config/plans.js";

// Platform-level document (shared by all schools, so it has no schoolId).
const subscriptionPlanSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[a-z0-9-]+$/, "slug may only contain a-z, 0-9 and -"],
    },
    description: { type: String, trim: true, maxlength: 300, default: "" },
    monthlyPrice: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "USD", uppercase: true, trim: true, minlength: 3, maxlength: 3 },
    features: {
      type: [{ type: String, enum: FEATURE_KEYS }],
      default: [],
    },
    // null = unlimited
    limits: {
      maxStudents: { type: Number, min: 1, default: null },
      maxTeachers: { type: Number, min: 1, default: null },
      // Upload storage per school in MB (null/missing = unlimited)
      maxStorageMB: { type: Number, min: 1, default: null },
    },
    // Email quotas PER SCHOOL on this plan, set by the platform owner. null = unlimited. No quota is
    // assumed anywhere in the code: until the owner sets one, nothing is limited.
    emailLimits: {
      dailyLimit: { type: Number, min: 0, default: null },
      monthlyLimit: { type: Number, min: 0, default: null },
    },
    isActive: { type: Boolean, default: true },
    isRecommended: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

subscriptionPlanSchema.index({ isActive: 1, sortOrder: 1 });

export default mongoose.model("SubscriptionPlan", subscriptionPlanSchema);
