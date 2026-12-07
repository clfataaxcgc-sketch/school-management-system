import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import { newTempCredentials, sendAccountCredentials } from "../services/emailService.js";

import User from "../models/User.js";
import Parent from "../models/Parent.js";
import Student from "../models/Student.js";

const PARENT_POPULATE = [
  { path: "user", select: "firstName lastName email phone profileImage status mustChangePassword createdAt" },
  {
    path: "children",
    populate: { path: "user", select: "firstName lastName email profileImage" },
  },
];

// Every id must be a Student of THIS school, otherwise we throw a 400.
const validateStudentIds = async (studentIds = [], schoolId) => {
  if (!Array.isArray(studentIds) || studentIds.length === 0) return [];
  const found = await Student.find({ _id: { $in: studentIds }, schoolId }).select("_id");
  if (found.length !== studentIds.length) {
    throw new ApiError(400, "One or more student IDs are invalid");
  }
  return found.map((s) => s._id);
};

// @desc    Create a parent (creates the User account + Parent profile,
//          optionally linking existing children both ways)
// @route   POST /api/parents
// @access  Private/Admin
const createParent = asyncHandler(async (req, res) => {
  const { firstName, lastName, email, phone, password, studentIds } = req.body;

  if (!firstName || !lastName || !email) {
    throw new ApiError(400, "firstName, lastName and email are required");
  }

  const existingUser = await User.findOne({ email: email.toLowerCase() });
  if (existingUser) {
    throw new ApiError(409, "An account with this email already exists");
  }

  const validatedStudentIds = await validateStudentIds(studentIds, req.schoolId);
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
    role: "parent",
    schoolId: req.schoolId,
  });

  const parent = await Parent.create({
    schoolId: req.schoolId,
    user: user._id,
    children: validatedStudentIds,
  });

  if (validatedStudentIds.length > 0) {
    await Student.updateMany(
      { _id: { $in: validatedStudentIds }, schoolId: req.schoolId },
      { $addToSet: { parents: parent._id } }
    );
  }

  await parent.populate(PARENT_POPULATE);

  // Only after the account is fully created. A failed email never undoes the account.
  const emailDelivery = password
    ? { status: "not_sent", error: "A password was set by the admin; share it securely." }
    : await sendAccountCredentials(user, tempPassword);

  res.status(201).json({
    success: true,
    parent,
    emailDelivery,
  });
});

// @desc    List parents with search + filter + pagination
// @route   GET /api/parents?search=&status=&page=&limit=
// @access  Private/Admin
const getParents = asyncHandler(async (req, res) => {
  const { search, status, page = 1, limit = 20 } = req.query;
  const pageNum = Math.max(Number(page) || 1, 1);
  const limitNum = Math.min(Number(limit) || 20, 100);

  const userQuery = { role: "parent", schoolId: req.schoolId };
  if (status) userQuery.status = status;
  if (search) {
    userQuery.$or = [
      { firstName: { $regex: search, $options: "i" } },
      { lastName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];
  }
  const matchingUserIds = await User.find(userQuery).distinct("_id");
  const parentFilter = { schoolId: req.schoolId };
  if (search || status) parentFilter.user = { $in: matchingUserIds };

  const [parents, total] = await Promise.all([
    Parent.find(parentFilter)
      .populate(PARENT_POPULATE)
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum),
    Parent.countDocuments(parentFilter),
  ]);

  res.status(200).json({
    success: true,
    parents,
    pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) },
  });
});

// @desc    Get one parent (with populated children)
// @route   GET /api/parents/:id
// @access  Private/Admin
const getParentById = asyncHandler(async (req, res) => {
  const parent = await Parent.findOne({ _id: req.params.id, schoolId: req.schoolId }).populate(
    PARENT_POPULATE
  );
  if (!parent) throw new ApiError(404, "Parent not found");
  res.status(200).json({ success: true, parent });
});

// @desc    Update a parent's User fields
// @route   PUT /api/parents/:id
// @access  Private/Admin
const updateParent = asyncHandler(async (req, res) => {
  const parent = await Parent.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!parent) throw new ApiError(404, "Parent not found");

  const userUpdates = {};
  ["firstName", "lastName", "phone", "profileImage", "status"].forEach((f) => {
    if (req.body[f] !== undefined) userUpdates[f] = req.body[f];
  });
  if (Object.keys(userUpdates).length > 0) {
    await User.findOneAndUpdate({ _id: parent.user, schoolId: req.schoolId }, userUpdates, {
      runValidators: true,
    });
  }

  await parent.populate(PARENT_POPULATE);
  res.status(200).json({ success: true, parent });
});

// @desc    Replace a parent's linked children (updates both sides)
// @route   PUT /api/parents/:id/children
// @access  Private/Admin
const updateParentChildren = asyncHandler(async (req, res) => {
  const parent = await Parent.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!parent) throw new ApiError(404, "Parent not found");

  const newStudentIds = await validateStudentIds(req.body.studentIds, req.schoolId);
  const oldIds = parent.children.map((id) => id.toString());
  const newIds = newStudentIds.map((id) => id.toString());

  const removed = oldIds.filter((id) => !newIds.includes(id));
  const added = newIds.filter((id) => !oldIds.includes(id));

  if (removed.length) {
    await Student.updateMany(
      { _id: { $in: removed }, schoolId: req.schoolId },
      { $pull: { parents: parent._id } }
    );
  }
  if (added.length) {
    await Student.updateMany(
      { _id: { $in: added }, schoolId: req.schoolId },
      { $addToSet: { parents: parent._id } }
    );
  }

  parent.children = newStudentIds;
  await parent.save();
  await parent.populate(PARENT_POPULATE);

  res.status(200).json({ success: true, parent });
});

// @desc    Delete a parent (removes Parent profile, User account, and
//          unlinks from any Student.parents arrays)
// @route   DELETE /api/parents/:id
// @access  Private/Admin
const deleteParent = asyncHandler(async (req, res) => {
  const parent = await Parent.findOne({ _id: req.params.id, schoolId: req.schoolId });
  if (!parent) throw new ApiError(404, "Parent not found");

  await Student.updateMany(
    { parents: parent._id, schoolId: req.schoolId },
    { $pull: { parents: parent._id } }
  );
  await User.deleteOne({ _id: parent.user, schoolId: req.schoolId });
  await parent.deleteOne();

  res.status(200).json({ success: true, message: "Parent deleted" });
});

// @desc    Get the logged-in parent's own profile (children list) — used by
//          self-service pages like the Attendance child selector
// @route   GET /api/parents/me
// @access  Private/Parent
const getMyParentProfile = asyncHandler(async (req, res) => {
  const parent = await Parent.findOne({ user: req.user._id, schoolId: req.schoolId }).populate(
    PARENT_POPULATE
  );
  if (!parent) throw new ApiError(404, "Parent profile not found");
  res.status(200).json({ success: true, parent });
});

export {
  createParent,
  getParents,
  getParentById,
  updateParent,
  updateParentChildren,
  deleteParent,
  getMyParentProfile,
};
