import mongoose from "mongoose";

// Gap-free per-school sequences (invoice and receipt numbers) via one atomic $inc.
const counterSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true },
    key: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { timestamps: false }
);
counterSchema.index({ schoolId: 1, key: 1 }, { unique: true });

export default mongoose.model("Counter", counterSchema);
