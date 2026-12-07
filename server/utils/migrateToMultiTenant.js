// One-time script for databases that already have data from the
// single-school version of the app.
//
//   node utils/migrateToMultiTenant.js
//
// What it does:
//   1. Creates a "default" school (if none exists yet).
//   2. Gives every existing record that has no schoolId to that school.
//   3. Rebuilds each collection's indexes so the old global unique
//      indexes (like Class.name) are replaced by per-school ones.
//   4. Moves old uploaded files into uploads/<defaultSchoolId>/ and fixes
//      the attachment urls stored on assignments and submissions.
//
// It is safe to run more than once.
import "dotenv/config";
import fs from "fs";
import path from "path";
import mongoose from "mongoose";

import School from "../models/School.js";
import User from "../models/User.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";
import Parent from "../models/Parent.js";
import Class from "../models/Class.js";
import Subject from "../models/Subject.js";
import Attendance from "../models/Attendance.js";
import Assignment from "../models/Assignment.js";
import Submission from "../models/Submission.js";
import Grade from "../models/Grade.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import Notification from "../models/Notification.js";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const modelsToMigrate = [
  User, Student, Teacher, Parent, Class, Subject, Attendance,
  Assignment, Submission, Grade, Conversation, Message, Notification,
];

// Finds the default school, or creates it the first time the script runs.
const getDefaultSchool = async () => {
  const existing = await School.findOne({ schoolEmail: "default@school.local" });
  if (existing) return existing;

  return School.create({
    schoolName: "Default School",
    schoolEmail: "default@school.local",
  });
};

// Step 4: old files lived in uploads/assignments and uploads/submissions.
// Files are now private per school, so move them into the default school's
// folder and update the saved urls.
const moveOldUploads = async (schoolId) => {
  const uploadRoot = path.join(__dirname, "..", "uploads");

  for (const subdir of ["assignments", "submissions"]) {
    const oldDir = path.join(uploadRoot, subdir);
    const newDir = path.join(uploadRoot, String(schoolId), subdir);
    if (fs.existsSync(oldDir) && !fs.existsSync(newDir)) {
      fs.mkdirSync(path.dirname(newDir), { recursive: true });
      fs.renameSync(oldDir, newDir);
      console.log(`Moved ${oldDir} -> ${newDir}`);
    }
  }

  for (const Model of [Assignment, Submission]) {
    const docs = await Model.find({ "attachments.url": /^\/uploads\/(assignments|submissions)\// });
    for (const doc of docs) {
      doc.attachments.forEach((file) => {
        file.url = file.url.replace(/^\/uploads\//, `/uploads/${schoolId}/`);
      });
      await doc.save();
    }
    console.log(`${Model.modelName}: ${docs.length} documents got new attachment urls`);
  }
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log("Connected to MongoDB");

  const defaultSchool = await getDefaultSchool();
  console.log(`Default school id: ${defaultSchool._id}`);

  for (const Model of modelsToMigrate) {
    // Step 2: only touch records that do not have a schoolId yet.
    const result = await Model.updateMany(
      { schoolId: { $exists: false } },
      { $set: { schoolId: defaultSchool._id } }
    );
    console.log(`${Model.modelName}: ${result.modifiedCount} records updated`);

    // Step 3: drop indexes that are not in the schema anymore and create
    // the new per-school ones.
    await Model.syncIndexes();
    console.log(`${Model.modelName}: indexes synced`);
  }

  await moveOldUploads(defaultSchool._id);

  await mongoose.disconnect();
  console.log("Done");
};

run().catch((error) => {
  console.error("Migration failed:", error.message);
  process.exit(1);
});
