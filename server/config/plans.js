// SINGLE SOURCE OF TRUTH for subscription plans.
//
// - FEATURE_CATALOG: every feature key the backend can gate on. Route
//   middleware (requireFeature("grades")) and the pricing UI both use these keys.
// - DEFAULT_PLANS: the three launch plans. They are copied into MongoDB by
//   ensureDefaultPlans() (only missing plans are inserted - later edits made by
//   the platform owner are never overwritten). After that the DATABASE is the
//   authority: the middleware always reads limits/features from the stored plan.
//
// Prices are monthly, in USD. A limit of null means "unlimited".

export const FEATURE_CATALOG = [
  { key: "admin_dashboard", label: "School administration dashboard", group: "Core" },
  { key: "students", label: "Student management", group: "Core" },
  { key: "teachers", label: "Teacher management", group: "Core" },
  { key: "classes", label: "Class management", group: "Core" },
  { key: "subjects", label: "Subject management", group: "Core" },
  { key: "attendance", label: "Attendance management", group: "Core" },
  { key: "academic_years", label: "Academic years & terms", group: "Core" },
  { key: "timetable", label: "Timetable management", group: "Core" },
  { key: "basic_reports", label: "Basic reports", group: "Reports & analytics" },
  { key: "advanced_reports", label: "Advanced reports", group: "Reports & analytics" },
  { key: "advanced_analytics", label: "Advanced analytics", group: "Reports & analytics" },
  { key: "data_export", label: "Data export (CSV)", group: "Reports & analytics" },
  { key: "grades", label: "Grade management", group: "Academics" },
  { key: "assignments", label: "Assignment management", group: "Academics" },
  { key: "exams", label: "Examination management", group: "Academics" },
  { key: "fees", label: "Fee management (invoices & receipts)", group: "Finance" },
  { key: "notifications", label: "Notifications", group: "Communication" },
  { key: "messaging", label: "Messaging", group: "Communication" },
  { key: "custom_branding", label: "Custom school branding", group: "Enterprise" },
  { key: "advanced_permissions", label: "Advanced user permissions", group: "Enterprise" },
  { key: "extra_admin_features", label: "Additional administrative features", group: "Enterprise" },
  { key: "standard_support", label: "Standard support", group: "Support" },
  { key: "priority_support", label: "Priority support", group: "Support" },
];

export const FEATURE_KEYS = FEATURE_CATALOG.map((f) => f.key);

const BASIC_FEATURES = [
  "admin_dashboard", "students", "teachers", "classes", "subjects",
  "attendance", "academic_years", "timetable", "basic_reports", "standard_support",
];
const PROFESSIONAL_FEATURES = [
  ...BASIC_FEATURES.filter((k) => k !== "standard_support"),
  "advanced_reports", "advanced_analytics", "grades", "exams", "assignments",
  "notifications", "messaging", "data_export", "fees", "priority_support",
];
const ENTERPRISE_FEATURES = [
  ...PROFESSIONAL_FEATURES,
  "custom_branding", "advanced_permissions", "extra_admin_features",
];

// Features introduced after the first release. `syncNewFeatures()` adds them to plans that
// are already in the database (only for the plans whose DEFAULT includes them).
export const FEATURES_ADDED_LATER = ["academic_years", "timetable", "exams", "fees"];

export const DEFAULT_PLANS = [
  {
    name: "Basic",
    slug: "basic",
    description: "For small schools getting organised.",
    monthlyPrice: 20,
    currency: "USD",
    features: BASIC_FEATURES,
    limits: { maxStudents: 100, maxTeachers: 10, maxStorageMB: 500 },
    isRecommended: false,
    sortOrder: 1,
  },
  {
    name: "Professional",
    slug: "professional",
    description: "For growing schools that need grades, assignments and communication.",
    monthlyPrice: 30,
    currency: "USD",
    features: PROFESSIONAL_FEATURES,
    limits: { maxStudents: 300, maxTeachers: 30, maxStorageMB: 5120 },
    isRecommended: true,
    sortOrder: 2,
  },
  {
    name: "Enterprise",
    slug: "enterprise",
    description: "For large schools: unlimited people, branding and advanced controls.",
    monthlyPrice: 50,
    currency: "USD",
    features: ENTERPRISE_FEATURES,
    limits: { maxStudents: null, maxTeachers: null, maxStorageMB: 51200 },
    isRecommended: false,
    sortOrder: 3,
  },
];

// New schools start with a free trial of this plan. Both values are
// configurable; set SUBSCRIPTION_TRIAL_DAYS=0 to require payment before use.
export const TRIAL_PLAN_SLUG = process.env.TRIAL_PLAN_SLUG || "professional";
export const getTrialDays = () => {
  const raw = process.env.SUBSCRIPTION_TRIAL_DAYS;
  const days = raw === undefined || raw === "" ? 14 : Number(raw);
  return Number.isFinite(days) && days >= 0 ? Math.floor(days) : 14;
};

// Usage resources that have a plan limit, and the limit field that controls each.
export const LIMITED_RESOURCES = {
  students: "maxStudents",
  teachers: "maxTeachers",
};

// Days a PAID (active) subscription keeps working after its end date while a renewal
// payment is awaited. 0 = no grace period.
export const getGraceDays = () => {
  const days = Number(process.env.SUBSCRIPTION_GRACE_DAYS ?? 0);
  return Number.isFinite(days) && days >= 0 ? Math.floor(days) : 0;
};
