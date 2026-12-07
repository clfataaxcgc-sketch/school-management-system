import asyncHandler from "../utils/asyncHandler.js";
import ApiError from "../utils/ApiError.js";
import School from "../models/School.js";
import User from "../models/User.js";
import { sendTokenResponse } from "../utils/generateToken.js";
import {
  createInitialSubscription, getActivePlanBySlug, getSubscriptionContext, ensureDefaultPlans,
} from "../services/subscriptionService.js";
import { planHasFeature } from "../utils/subscriptionRules.js";

// @desc    Register a new school together with its first admin account
// @route   POST /api/schools/register
// @access  Public
const registerSchool = asyncHandler(async (req, res) => {
  // Registration now REQUIRES a verified payment: schools register through POST /api/registrations.
  // This legacy unpaid endpoint only exists for local development and automated tests, and is
  // refused in production no matter what the variable says.
  const unpaidAllowed = String(process.env.ALLOW_UNPAID_REGISTRATION).toLowerCase() === "true" && process.env.NODE_ENV !== "production";
  if (!unpaidAllowed) {
    throw new ApiError(402, "Registration requires payment. Start it at /api/registrations.", [], { code: "PAYMENT_REQUIRED" });
  }
  const {
    schoolName,
    schoolEmail,
    schoolAddress,
    phone,
    firstName,
    lastName,
    email,
    password,
  } = req.body;

  // 1. Check the required fields
  if (!schoolName || !schoolEmail) {
    throw new ApiError(400, "schoolName and schoolEmail are required");
  }
  if (!firstName || !lastName || !email || !password) {
    throw new ApiError(400, "Admin firstName, lastName, email and password are required");
  }

  // Everything we use must be plain text (not an object or an array)
  const mustBeText = [schoolName, schoolEmail, firstName, lastName, email, password];
  if (!mustBeText.every((value) => typeof value === "string")) {
    throw new ApiError(400, "All fields must be text");
  }

  // Optional plan choice (a slug such as "basic"). It is checked against the
  // plans stored in the database; a school never sets its own price or limits.
  let chosenPlanSlug;
  if (req.body.planSlug !== undefined) {
    if (typeof req.body.planSlug !== "string") throw new ApiError(400, "planSlug must be text");
    await ensureDefaultPlans();
    if (!(await getActivePlanBySlug(req.body.planSlug))) throw new ApiError(400, "The selected plan is not available");
    chosenPlanSlug = req.body.planSlug;
  }

  // 2. Make sure the school email and the admin email are not used already
  const schoolExists = await School.findOne({ schoolEmail: schoolEmail.toLowerCase() });
  if (schoolExists) {
    throw new ApiError(409, "A school with this email is already registered");
  }

  const userExists = await User.findOne({ email: email.toLowerCase() });
  if (userExists) {
    throw new ApiError(409, "An account with this email already exists");
  }

  // 3. Create the school
  const school = await School.create({
    schoolName,
    schoolEmail,
    schoolAddress,
    phone,
  });

  // 4. Create the first user. The role is always "admin" - we never take
  //    the role from the request body.
  let admin;
  try {
    admin = await User.create({
      firstName,
      lastName,
      email,
      password,
      phone,
      role: "admin",
      schoolId: school._id,
    });
  } catch (error) {
    // If the admin could not be created (for example a validation error),
    // remove the school so we do not leave an empty school behind.
    await School.findByIdAndDelete(school._id);
    throw error;
  }

  // 4b. Every school gets a subscription (a trial by default, see config/plans.js).
  try {
    await createInitialSubscription(school._id, chosenPlanSlug);
  } catch (error) {
    await User.deleteOne({ _id: admin._id, schoolId: school._id });
    await School.findByIdAndDelete(school._id);
    throw error;
  }

  // 5. Log the new admin in (sets the cookie and returns the token)
  sendTokenResponse(admin, 201, res);
});

// @desc    Get the logged-in user's own school (name, logo, ...)
// @route   GET /api/schools/me
// @access  Private (any school role)
const getMySchool = asyncHandler(async (req, res) => {
  const school = await School.findById(req.schoolId);
  if (!school) throw new ApiError(404, "School not found");
  res.status(200).json({ success: true, school });
});

// @desc    Update the school profile. Only these fields can change - the
//          status can only be changed by the platform owner.
// @route   PUT /api/schools/me
// @access  Private/Admin
const updateMySchool = asyncHandler(async (req, res) => {
  const school = await School.findById(req.schoolId);
  if (!school) throw new ApiError(404, "School not found");

  // Custom branding (the school logo) is an Enterprise feature, enforced here on the server.
  if (req.body.logo !== undefined && req.body.logo !== school.logo) {
    const ctx = await getSubscriptionContext(req.schoolId);
    if (!ctx.access.hasAccess || !planHasFeature(ctx.plan, "custom_branding")) {
      throw new ApiError(403, "Custom school branding is available on the Enterprise plan.", [], {
        code: "FEATURE_NOT_AVAILABLE", details: { feature: "custom_branding", currentPlan: ctx.plan?.slug || null, requiredPlan: "enterprise" },
      });
    }
  }

  // The fee currency (3 letters, e.g. USD) is the currency of the school's own invoices.
  if (req.body.feeCurrency !== undefined) {
    if (typeof req.body.feeCurrency !== "string" || !/^[A-Za-z]{3}$/.test(req.body.feeCurrency)) {
      throw new ApiError(400, "feeCurrency must be a 3-letter currency code");
    }
    school.feeCurrency = req.body.feeCurrency.toUpperCase();
  }

  ["schoolName", "schoolAddress", "phone", "logo"].forEach((field) => {
    if (req.body[field] !== undefined) school[field] = req.body[field];
  });
  await school.save();

  res.status(200).json({ success: true, school });
});

export { registerSchool, getMySchool, updateMySchool };
