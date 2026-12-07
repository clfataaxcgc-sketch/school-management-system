// Marketing copy that is NOT stored in the database.
// Plans, prices, limits and feature lists are never written here - the landing
// page reads them from the server (GET /api/plans).

export const SCHOOL_TYPES = ["Primary schools", "Secondary schools", "Private academies", "Training centres", "Multi-campus groups"];

// Real customer quotes only. While this list is empty the Testimonials section is
// not rendered at all (no invented quotes or logos). Add entries as
// { quote, name, role, school } once real customers agree to be quoted.
export const TESTIMONIALS = [];

export const MANAGEMENT_GROUPS = [
  {
    title: "Academics",
    items: ["Classes and subjects with assigned teachers", "Attendance taken per class and subject", "Grades with automatic summaries", "Assignments with file attachments and submissions"],
  },
  {
    title: "People",
    items: ["Students, teachers and parents in one place", "Secure accounts with role-based access", "Parents follow their children's progress", "Each school has its own administrator"],
  },
  {
    title: "Communication",
    items: ["Real-time messaging between school members", "Instant notifications", "Online presence indicators", "Everything stays inside your school"],
  },
];

export const ANALYTICS_POINTS = [
  "Attendance trends by class and subject",
  "Grade distribution and class comparison",
  "CSV export of attendance and grades",
  "Dashboards for administrators and teachers",
];

export const FAQS = [
  { q: "Can one platform really serve many schools safely?", a: "Yes. Every school is a separate tenant with its own administrator. Every request is checked on the server against the school of the logged-in user, so one school can never read another school's students, teachers, payments or reports." },
  { q: "How do plans and limits work?", a: "Each plan includes a set of features and a maximum number of students and teachers. The limits are enforced by the server, not just the screen, so they cannot be bypassed by calling the API directly." },
  { q: "Can I change or cancel my plan?", a: "Yes. Administrators can upgrade at any time, schedule a downgrade for the next renewal (if usage fits the smaller plan), or cancel. After cancelling you keep access until the end of the period you paid for." },
  { q: "Is there a free trial?", a: "New schools start with a trial period so they can explore the platform before paying. The trial plan and its length are set by the platform and shown in your subscription page." },
  { q: "How are payments handled?", a: "A subscription only becomes active after the server has verified the payment. The amount always comes from the plan stored on the server, never from the browser. Card details are never stored by this application." },
  { q: "Who can see what?", a: "School administrators manage the school, teachers manage their classes, students and parents see their own information. These roles are enforced by the server." },
  { q: "Can I use it on a phone?", a: "Yes. The interface is responsive and works on phones, tablets and desktops, in light or dark mode." },
];
