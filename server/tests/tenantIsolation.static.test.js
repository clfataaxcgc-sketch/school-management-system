// Static audit (needs NO database): reads the source code and checks that
// every database query on school data includes a schoolId filter.
// It cannot replace the integration tests, but it catches the most common
// mistake - forgetting `schoolId` in a new query - on every `npm test`.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ROOT = path.join(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(ROOT, relativePath), "utf8");
const listFiles = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(".js"));

// Models that hold school data. School itself is not here on purpose.
const TENANT_MODELS = [
  "User", "Student", "Teacher", "Parent", "Class", "Subject", "Attendance",
  "Assignment", "Submission", "Grade", "Conversation", "Message", "Notification", "Model",
];
const QUERY_METHODS = [
  "find", "findOne", "countDocuments", "updateMany", "updateOne", "deleteMany", "deleteOne",
  "aggregate", "findOneAndUpdate", "findOneAndDelete", "exists", "distinct", "create",
];
const BANNED_METHODS = ["findById", "findByIdAndUpdate", "findByIdAndDelete", "findByIdAndRemove"];

// Controllers that work across schools BY DESIGN: login, school registration, the
// platform owner's tools, the public pricing/webhook endpoints.
const PLATFORM_LEVEL_CONTROLLERS = [
  "authController.js", "schoolController.js", "platformController.js",
  "platformSubscriptionController.js", "publicController.js",
  "platformEmailController.js", // platform owner: email logs/quotas across schools
  "registrationController.js", // public registration (no school exists yet) + platform owner list
];

// Files that must follow the rule. Controllers that work across schools by
// design (login, school registration, platform owner) are checked separately.
const FILES_TO_AUDIT = [
  ...listFiles("controllers")
    .filter((f) => !PLATFORM_LEVEL_CONTROLLERS.includes(f))
    .map((f) => `controllers/${f}`),
  "utils/messagingContacts.js",
  "utils/teachingAssignment.js",
  "utils/generateCredentials.js",
  "utils/notifications.js",
];

// Returns the text between the parentheses that start at `openIndex`.
const getCallArguments = (source, openIndex) => {
  let depth = 0;
  for (let i = openIndex; i < source.length; i++) {
    if (source[i] === "(") depth++;
    if (source[i] === ")") {
      depth--;
      if (depth === 0) return source.slice(openIndex + 1, i);
    }
  }
  return source.slice(openIndex + 1);
};

// If a query uses a variable (e.g. Student.find(studentFilter)), look at where
// the variable is defined and check schoolId is there.
// We use the NEAREST definition written before the query, because the same
// variable name (like `filter`) is used in many functions of one file.
const resolveVariable = (source, name, beforeIndex) => {
  const regex = new RegExp(`(?:const|let)\\s+${name}\\s*=\\s*`, "g");
  let found = null;
  let match;
  while ((match = regex.exec(source)) !== null && match.index < beforeIndex) found = match;
  if (!found) return "";
  return source.slice(found.index, found.index + 400);
};

const findProblems = (file) => {
  const source = read(file);
  const problems = [];
  const callRegex = new RegExp(`\\b(${TENANT_MODELS.join("|")})\\.(\\w+)\\(`, "g");

  let match;
  while ((match = callRegex.exec(source)) !== null) {
    const [, model, method] = match;
    const line = source.slice(0, match.index).split("\n").length;
    const args = getCallArguments(source, match.index + match[0].length - 1).trim();

    if (BANNED_METHODS.includes(method)) {
      // Only allowed: removing the User we created a moment ago after a failed signup.
      if (!(method === "findByIdAndDelete" && args === "user._id")) {
        problems.push(`${file}:${line} ${model}.${method}() cannot filter by schoolId - use findOne({ _id, schoolId })`);
      }
      continue;
    }
    if (!QUERY_METHODS.includes(method)) continue;

    // Global e-mail uniqueness check: e-mails are unique across all schools on purpose.
    if (model === "User" && method === "findOne" && /^\{\s*email:/.test(args)) continue;

    let textToCheck = args;
    if (/^[A-Za-z_]\w*$/.test(args)) textToCheck = resolveVariable(source, args, match.index);
    // aggregate([{ $match: someVariable }, ...]) - look at the variable too
    const matchVariable = /\$match:\s*([A-Za-z_]\w*)\s*[,}]/.exec(args);
    if (matchVariable) textToCheck += resolveVariable(source, matchVariable[1], match.index);

    if (!/schoolId/.test(textToCheck)) {
      problems.push(`${file}:${line} ${model}.${method}(${args.slice(0, 60).replace(/\s+/g, " ")}) has no schoolId`);
    }
  }

  // `new Grade({...})` creates a document too
  const newRegex = new RegExp(`new\\s+(${TENANT_MODELS.join("|")})\\(`, "g");
  while ((match = newRegex.exec(source)) !== null) {
    const line = source.slice(0, match.index).split("\n").length;
    const args = getCallArguments(source, match.index + match[0].length - 1);
    if (!/schoolId/.test(args)) problems.push(`${file}:${line} new ${match[1]}() has no schoolId`);
  }
  return problems;
};

describe("tenant isolation (static audit)", () => {
  for (const file of FILES_TO_AUDIT) {
    test(`${file}: every school query is filtered by schoolId`, () => {
      assert.deepEqual(findProblems(file), []);
    });
  }

  test("controllers never read schoolId from the request body, query or params", () => {
    const offenders = [];
    for (const file of listFiles("controllers")) {
      const source = read(`controllers/${file}`);
      if (/req\.(body|query|params)\.schoolId/.test(source) || /\{[^}]*\bschoolId\b[^}]*\}\s*=\s*req\.(body|query|params)/.test(source)) {
        offenders.push(file);
      }
    }
    assert.deepEqual(offenders, []);
  });

  test("every model except School and the platform-owner User requires schoolId", () => {
    for (const file of fs.readdirSync(path.join(ROOT, "models")).filter((f) => f.endsWith(".js"))) {
      // Platform-level models (not owned by one school; PendingRegistration exists before its school does): the school itself, the plan
      // catalogue shared by every school, and the platform audit log.
      if (["School.js", "SubscriptionPlan.js", "AuditLog.js", "PendingRegistration.js"].includes(file)) continue;
      const source = read(`models/${file}`);
      assert.match(source, /schoolId/, `${file} has no schoolId`);
      assert.match(source, /schoolId[\s\S]{0,200}required/, `${file}: schoolId is not required`);
    }
  });

  test("school routes are protected (no route file forgets the protect middleware)", () => {
    const publicOnes = ["index.js", "authRoutes.js", "schoolRoutes.js", "publicRoutes.js", "registrationRoutes.js"]; // checked below
    for (const file of listFiles("routes")) {
      if (publicOnes.includes(file)) continue;
      assert.match(read(`routes/${file}`), /protect/, `${file} does not use protect`);
    }
    // schoolRoutes: only /register is public
    const schoolRoutes = read("routes/schoolRoutes.js");
    assert.match(schoolRoutes, /router\.get\("\/me", protect/);
    assert.match(schoolRoutes, /router\.put\("\/me", protect, authorize\("admin"\)/);
  });

  test("the public webhook verifies the payment signature before doing anything", () => {
    const controller = read("controllers/publicController.js");
    const verifyAt = controller.indexOf("verifySignature(");
    const settleAt = controller.indexOf("settleTransactionSuccess(");
    assert.ok(verifyAt > -1 && settleAt > verifyAt, "signature must be verified before a payment is settled");
    assert.match(read("routes/publicRoutes.js"), /router\.post\("\/payments\/webhook", handleWebhook\)/);
  });

  test("every school feature route is gated by the subscription middleware", () => {
    const gated = {
      "studentRoutes.js": "requireFeature(\"students\")", "teacherRoutes.js": "requireFeature(\"teachers\")",
      "classRoutes.js": "requireFeature(\"classes\")", "subjectRoutes.js": "requireFeature(\"subjects\")",
      "attendanceRoutes.js": "requireFeature(\"attendance\")", "assignmentRoutes.js": "requireFeature(\"assignments\")",
      "gradeRoutes.js": "requireFeature(\"grades\")", "messageRoutes.js": "requireFeature(\"messaging\")",
      "notificationRoutes.js": "requireFeature(\"notifications\")", "adminRoutes.js": "requireFeature(\"admin_dashboard\")",
      "parentRoutes.js": "requireActiveSubscription", "uploadRoutes.js": "requireFeature(\"assignments\")",
    };
    for (const [file, needle] of Object.entries(gated)) {
      assert.ok(read(`routes/${file}`).includes(needle), `${file} is missing ${needle}`);
    }
    assert.match(read("routes/studentRoutes.js"), /checkPlanLimit\("students"\)/);
    assert.match(read("routes/teacherRoutes.js"), /checkPlanLimit\("teachers"\)/);
    assert.match(read("routes/reportRoutes.js"), /requireFeature\("advanced_reports"\)/);
    assert.match(read("routes/reportRoutes.js"), /requireFeature\("data_export"\)/);
  });

  test("school admins have no route that can change a payment status", () => {
    const source = read("routes/subscriptionRoutes.js");
    assert.doesNotMatch(source, /confirm|reject|status/i);
    const platform = read("routes/platformRoutes.js");
    assert.match(platform, /router\.use\(protectPlatformOwner/);
    assert.match(platform, /payments\/:id\/confirm/);
  });

  test("platform routes use the platform-owner guard", () => {
    const source = read("routes/platformRoutes.js");
    assert.match(source, /router\.use\(protectPlatformOwner/);
  });

  test("uploaded files are only served to logged-in users of the same school", () => {
    const server = read("server.js");
    assert.match(server, /app\.use\(\s*"\/uploads",\s*protect,\s*onlyOwnSchoolFiles/);
    const upload = read("middleware/upload.js");
    assert.match(upload, /String\(req\.schoolId\)/);
  });

  test("sockets check the user and the school before connecting", () => {
    const source = read("utils/socket.js");
    assert.match(source, /School\.findById/);
    assert.match(source, /school\.status !== "active"/);
    assert.doesNotMatch(source, /io\.emit\(/, "presence must not be broadcast to every school");
  });
});
