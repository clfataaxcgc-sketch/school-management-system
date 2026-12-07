import mongoose from "mongoose";

// The gradebook's unique index used to be (school, student, subject, class); it now also contains the
// academic year. Mongoose creates the new index automatically but never drops the old one, and the
// old one would reject a second year's row. Dropping an index never deletes data.
// Runs on server start (AUTO_FIX_INDEXES=false disables it) and from the migration script.
export const fixGradeIndexes = async (Grade) => {
  const legacy = "schoolId_1_student_1_subject_1_class_1";
  const indexes = await Grade.collection.indexes().catch(() => []);
  let dropped = false;
  if (indexes.some((i) => i.name === legacy)) {
    await Grade.collection.dropIndex(legacy);
    dropped = true;
  }
  await Grade.createIndexes(); // makes sure the new (year-aware) unique index exists
  return { dropped };
};

export const isConnected = () => mongoose.connection.readyState === 1;
