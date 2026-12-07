import UsageCounter from "../models/UsageCounter.js";
import Student from "../models/Student.js";
import Teacher from "../models/Teacher.js";

// Plan limits are enforced with an ATOMIC counter so that many simultaneous
// requests can never push a school past its limit:
//
//   reserveSlot()  -> one findOneAndUpdate that only increments while
//                     counter < limit. MongoDB applies it atomically, so of N
//                     parallel requests exactly (limit - used) can succeed.
//   releaseSlot()  -> gives the slot back (failed request, or an item deleted).
//
// The counter is created on first use from the real document count.
// Works on a standalone MongoDB - no transactions / replica set required.

const COUNT_BY_RESOURCE = {
  students: (schoolId) => Student.countDocuments({ schoolId }),
  teachers: (schoolId) => Teacher.countDocuments({ schoolId }),
};

export const getRealUsage = async (schoolId) => {
  const [students, teachers] = await Promise.all([
    COUNT_BY_RESOURCE.students(schoolId),
    COUNT_BY_RESOURCE.teachers(schoolId),
  ]);
  return { students, teachers };
};

const ensureCounter = async (schoolId) => {
  if (await UsageCounter.exists({ schoolId })) return;
  const usage = await getRealUsage(schoolId);
  try {
    await UsageCounter.updateOne(
      { schoolId },
      { $setOnInsert: { schoolId, students: usage.students, teachers: usage.teachers } },
      { upsert: true }
    );
  } catch (err) {
    if (err.code !== 11000) throw err; // another request created it first: fine
  }
};

// limit === null means unlimited (the counter is still kept accurate so a later
// downgrade starts from the right number).
export const reserveSlot = async (schoolId, resource, limit) => {
  if (!COUNT_BY_RESOURCE[resource]) throw new Error(`Unknown resource: ${resource}`);
  await ensureCounter(schoolId);

  const filter = { schoolId };
  if (limit !== null) filter[resource] = { $lt: limit };

  const updated = await UsageCounter.findOneAndUpdate(filter, { $inc: { [resource]: 1 } }, { new: true });
  return !!updated;
};

export const releaseSlot = async (schoolId, resource) => {
  await UsageCounter.updateOne({ schoolId, [resource]: { $gt: 0 } }, { $inc: { [resource]: -1 } });
};

// Re-syncs the counter with the real number of documents. Only run it when the
// school is idle (maintenance script / platform-owner action): while requests
// are in flight the real count is legitimately lower than the counter.
export const reconcileUsage = async (schoolId) => {
  const usage = await getRealUsage(schoolId);
  await UsageCounter.updateOne(
    { schoolId },
    { $set: { students: usage.students, teachers: usage.teachers }, $setOnInsert: { schoolId } },
    { upsert: true }
  );
  return usage;
};
