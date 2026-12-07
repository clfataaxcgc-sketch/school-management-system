import mongoose from "mongoose";

// A 1:1 conversation. `participants` always holds exactly 2 User ids —
// group chat isn't part of the spec (Parent↔Teacher, Student↔Teacher,
// Admin↔Teacher, Admin↔Parent are all pairwise). lastMessage is denormalized
// so the conversation list can render previews without a join per row.
const conversationSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: "School", required: true, index: true },
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }],
    lastMessage: {
      text: String,
      sender: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      createdAt: Date,
    },
  },
  { timestamps: true }
);

conversationSchema.index({ participants: 1 });

export default mongoose.model("Conversation", conversationSchema);
