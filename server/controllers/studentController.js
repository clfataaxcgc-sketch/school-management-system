import asyncHandler from "../utils/asyncHandler.js";
import { releaseSlot } from "../services/usageService.js";
import ApiError from "../utils/ApiError.js";
import { newTempCredentials, sendAccountCredentials } from "../services/emailService.js";

import User from "../models/User.js";
import Student from "../models/Student.js";
import Parent from "../models/Parent.js";
import Class from "../models/Class.js";
import { generateUniqueCode } from "../utils/generateCredentials.js";

const STUDENT_POPULATE = [
  { path: "user", select: "firstName lastName email phone profileImage status mustChangePassword createdAt" },
  { path: "class", select: "name academicYear" },
  {
    path: "parents",
    populate: { path: "user", select: "firstName lastName email phone" },
  },
];

// Validates that every id in parentIds refers to an existing Parent of THIS
// school, and returns them as Mongo ObjectIds. Throws a 400 if any is invalid
// (a parent from another school is treated as "invalid").
const validateParentIds = async (parentIds = [], schoolId) => {
  if (!Array.isArray(parentIds) || parentIds.length === 0) return [];
  const found = await Parent.find({ _id: { $in: parentIds }, schoolId }).select("_id");
  if (found.length !== parentIds.length) {
    throw new ApiError(400, "One or more parent IDs are invalid");
  }
  return found.map((p) => p._id);
};

// @desc    Create a student (creates the User account + Student profile,
//          optionally linking existing parents both ways)
// @route   POST /api/students
// @access  Private/Admin
const createStudent = asyncHandler(async (req, res) => {
  const {
    firstName,
    lastName,
    email,
    phone,
    password,
    studentId,
    dateOfBirth,
    gender,
    parentIds,
    classId,
  } = req.body;

  if (!firstName || !lastName || !email) {
    throw new ApiError(400, "firstName, lastName and email are required");
  }

  const existingUser = await User.findOne({ email: email.toLowerCase() });
  if (existingUser) {
    throw new ApiError(409, "An account with this email already exists");
  }

  const validatedParentIds = await validateParentIds(parentIds, req.schoolId);

  let validatedClassId = null;
  if (classId) {
    const cls = await Class.findOne({ _id: classId, schoolId: req.schoolId }).select("_id");
    if (!cls) throw new ApiError(400, "Invalid class ID");
    validatedClassId = cls._id;
  }

  // No password given: the system generates a temporary one and emails it. A password supplied by
  // the admin is still temporary (the user must change it) but is not emailed.
  const creds = newTempCredentials();
  const tempPassword = password || creds.tempPassword;

  const user = await User.create({
    firstName,
    lastName,
    email,
    phone,
    password: tempPassword,
    mustChangePassword: true,
    tempPasswordExpiresAt: creds.tempPasswordExpiresAt,
    role: "student",
    schoolId: req.schoolId,
  });

  let student;
  try {
    const finalStudentId = studentId || (await generateUniqueCode(Student, "studentId", "STU", req.schoolId));

    student = await Student.create({
      schoolId: req.schoolId,
      user: user._id,
      studentId: finalStudentId,
      dateOfBirth,
      gender,
      parents: validatedParentIds,
      class: validatedClassId,
    });
  } catch (err) {
    // Roll back the User we just created so we don't leave an orphaned
    // account if the Student profile fails to save (e.g. duplicate studentId).
    await User.findByIdAndDelete(user._id);
    throw err;
  }

  if (validatedParentIds.length > 0) {
    await Parent.updateMany(
      { _id: { $in: validatedParentIds }, schoolId: req.schoolId },
      { $addToSet: { children: student._id } }
    );
  }

  await student.populate(STUDENT_POPULATE);

  // Only after the account is fully created. A failed email never undoes the account.
  const emailDelivery = password
    ? { status: "not_sent", error: "A password was set by the admin; share it securely." }
    : await sendAccountCredentials(user, tempPassword);

  res.status(201).json({
    success: true,
    student,
    emailDelivery,
  });
});

// @desc    List students with search + filters + pagination
// @route   GET /api/students?search=&status=&page=&limit=
// @access  Private/Admin
const getStudents = asyncHandler(async (req, res) => {
  const { search, status, page = 1, limit = 20 } = req.query;
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Number(limit) || 20, 100);

  // Search by name/email requires matching against User first (that's
  // where those fields live), then filtering Student by the resulting ids
  // — combined with a direct studentId match so searching "STU2026..." works too.
  const userQuery = { role: "student", schoolId: req.schoolId };
  if (status) userQuery.status = status;
  if (search) {
    userQuery.$or = [
      { firstName: { $regex: search, $options: "i" } },
      { lastName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];
  }
  const matchingUserIds = await User.find(userQuery).distinct("_id");

  // Every student query starts with the school filter.
  let studentFilter = { schoolId: req.schoolId };
  if (search) {
    studentFilter.$or = [
      { user: { $in: matchingUserIds } },
      { studentId: { $regex: search, $options: "i" } },
    ];
  } else if (status) {
    studentFilter.user = { $in: matchingUserIds };
  }

  const [students, total] = await Promise.all([
    Student.find(studentFilter)
      .populate(STUDENT_POPULATE)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Student.countDocuments(studentFilter),
  ]);

  res.status(200).json({
    success: true,
    students,
    pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
  });
});

// @desc    Get one student
// @route   GET /api/students/:id
// @access  Private/Admin
const getStudentById = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, schoolId: req.schoolId }).populate(STUDENT_POPULATE);
  if (!student) throw new ApiError(404, "Student not found");
  res.status(200).json({ success: true, student });
});

// @desc    Update a student (User fields + Student fields)
// @route   PUT /api/students/:id
// @access  Private/Admin
const updateStudent = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!student) throw new ApiError(404, "Student not found");

  const userUpdates = {};
  ["firstName", "lastName", "phone", "profileImage", "status"].forEach((f) => {
    if (req.body[f] !== undefined) userUpdates[f] = req.body[f];
  });
  if (Object.keys(userUpdates).length > 0) {
    await User.findOneAndUpdate({ _id: student.user, schoolId: req.schoolId }, userUpdates, {
      runValidators: true,
    });
  }

  const studentUpdates = {};
  ["dateOfBirth", "gender"].forEach((f) => {
    if (req.body[f] !== undefined) studentUpdates[f] = req.body[f];
  });

  if (req.body.classId !== undefined) {
    if (req.body.classId === null || req.body.classId === "") {
      studentUpdates.class = null;
    } else {
      const cls = await Class.findOne({ _id: req.body.classId, schoolId: req.schoolId }).select("_id");
      if (!cls) throw new ApiError(400, "Invalid class ID");
      studentUpdates.class = cls._id;
    }
  }

  if (Object.keys(studentUpdates).length > 0) {
    Object.assign(student, studentUpdates);
    await student.save();
  }

  await student.populate(STUDENT_POPULATE);
  res.status(200).json({ success: true, student });
});

// @desc    Replace a student's linked parents (updates both sides)
// @route   PUT /api/students/:id/parents
// @access  Private/Admin
const updateStudentParents = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!student) throw new ApiError(404, "Student not found");

  const newParentIds = await validateParentIds(req.body.parentIds, req.schoolId);
  const oldParentIds = student.parents.map((id) => id.toString());
  const newIds = newParentIds.map((id) => id.toString());

  const removed = oldParentIds.filter((id) => !newIds.includes(id));
  const added = newIds.filter((id) => !oldParentIds.includes(id));

  if (removed.length) {
    await Parent.updateMany(
      { _id: { $in: removed }, schoolId: req.schoolId },
      { $pull: { children: student._id } }
    );
  }
  if (added.length) {
    await Parent.updateMany(
      { _id: { $in: added }, schoolId: req.schoolId },
      { $addToSet: { children: student._id } }
    );
  }

  student.parents = newParentIds;
  await student.save();
  await student.populate(STUDENT_POPULATE);

  res.status(200).json({ success: true, student });
});

// @desc    Delete a student (removes Student profile, User account, and
//          unlinks from any Parent.children arrays)
// @route   DELETE /api/students/:id
// @access  Private/Admin
const deleteStudent = asyncHandler(async (req, res) => {
  const student = await Student.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!student) throw new ApiError(404, "Student not found");

  await Parent.updateMany(
    { children: student._id, schoolId: req.schoolId },
    { $pull: { children: student._id } }
  );
  await User.deleteOne({ _id: student.user, schoolId: req.schoolId });
  await student.deleteOne();
  await releaseSlot(req.schoolId, "students");

  res.status(200).json({ success: true, message: "Student deleted" });
});

export {
  createStudent,
  getStudents,
  getStudentById,
  updateStudent,
  updateStudentParents,
  deleteStudent,
};
