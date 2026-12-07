import { NavLink } from "react-router-dom";
import {
  FiHome,
  FiMail,
  FiUser,
  FiUsers,
  FiUserCheck,
  FiUserPlus,
  FiGrid,
  FiBook,
  FiCheckSquare,
  FiClipboard,
  FiAward,
  FiBarChart2,
  FiSettings,
  FiLock,
  FiCreditCard,
  FiDollarSign,
  FiLayers,
  FiClock,
  FiFileText,
  FiActivity,
} from "react-icons/fi";
import { useAuth } from "../../context/AuthContext.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import { getDashboardPath } from "../../utils/roleRedirect.js";

const roleLabel = {
  admin: "Admin",
  teacher: "Teacher",
  student: "Student",
  parent: "Parent",
  platform_owner: "Platform Owner",
};

// Links beyond Dashboard/Profile that only make sense for a given role.
const roleLinks = {
  platform_owner: [
    { to: "/platform/subscriptions", label: "Subscriptions", icon: <FiLayers /> },
    { to: "/platform/payments", label: "Payments", icon: <FiDollarSign /> },
    { to: "/platform/registrations", label: "Registrations", icon: <FiUserPlus /> },
    { to: "/platform/plans", label: "Plans", icon: <FiCreditCard /> },
    { to: "/platform/email", label: "Email", icon: <FiMail /> },
    { to: "/platform/activity", label: "Activity log", icon: <FiActivity /> },
  ],
  admin: [
    { to: "/admin/students", feature: "students", label: "Students", icon: <FiUsers /> },
    { to: "/admin/teachers", feature: "teachers", label: "Teachers", icon: <FiUserCheck /> },
    { to: "/admin/parents", label: "Parents", icon: <FiUserPlus /> },
    { to: "/admin/classes", feature: "classes", label: "Classes", icon: <FiGrid /> },
    { to: "/admin/subjects", feature: "subjects", label: "Subjects", icon: <FiBook /> },
    { to: "/admin/academic-years", feature: "academic_years", label: "Academic Years", icon: <FiLayers /> },
    { to: "/admin/timetable", feature: "timetable", label: "Timetable", icon: <FiClock /> },
    { to: "/admin/exams", feature: "exams", label: "Examinations", icon: <FiFileText /> },
    { to: "/admin/fees", feature: "fees", label: "Fees", icon: <FiDollarSign /> },
    { to: "/admin/reports", feature: "basic_reports", label: "Reports", icon: <FiBarChart2 /> },
    { to: "/admin/activity", label: "Activity log", icon: <FiActivity /> },
    { to: "/admin/subscription", label: "Subscription", icon: <FiCreditCard /> },
    { to: "/admin/school", label: "School Settings", icon: <FiSettings /> },
  ],
  teacher: [
    { to: "/teacher/attendance", feature: "attendance", label: "Take Attendance", icon: <FiCheckSquare /> },
    { to: "/teacher/assignments", feature: "assignments", label: "Assignments", icon: <FiClipboard /> },
    { to: "/teacher/timetable", feature: "timetable", label: "Timetable", icon: <FiClock /> },
    { to: "/teacher/exams", feature: "exams", label: "Examinations", icon: <FiFileText /> },
    { to: "/teacher/grades", feature: "grades", label: "Grades", icon: <FiAward /> },
    { to: "/teacher/reports", feature: "basic_reports", label: "Reports", icon: <FiBarChart2 /> },
  ],
  student: [
    { to: "/student/attendance", feature: "attendance", label: "My Attendance", icon: <FiCheckSquare /> },
    { to: "/student/assignments", feature: "assignments", label: "Assignments", icon: <FiClipboard /> },
    { to: "/student/timetable", feature: "timetable", label: "Timetable", icon: <FiClock /> },
    { to: "/student/exams", feature: "exams", label: "Examinations", icon: <FiFileText /> },
    { to: "/student/fees", feature: "fees", label: "Fees", icon: <FiDollarSign /> },
    { to: "/student/grades", feature: "grades", label: "Grades", icon: <FiAward /> },
  ],
  parent: [
    { to: "/parent/attendance", feature: "attendance", label: "Attendance", icon: <FiCheckSquare /> },
    { to: "/parent/assignments", feature: "assignments", label: "Assignments", icon: <FiClipboard /> },
    { to: "/parent/timetable", feature: "timetable", label: "Timetable", icon: <FiClock /> },
    { to: "/parent/exams", feature: "exams", label: "Examinations", icon: <FiFileText /> },
    { to: "/parent/grades", feature: "grades", label: "Grades", icon: <FiAward /> },
  ],
};

export default function Sidebar({ role, open, onClose }) {
  const { school } = useAuth();
  const { hasFeature } = useSubscription();
  const links = [
    { to: getDashboardPath(role), label: "Dashboard", icon: <FiHome /> },
    ...(roleLinks[role] || []),
    { to: "/profile", label: "Profile", icon: <FiUser /> },
  ];

  return (
    <>
      <aside data-print="hide"
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-base-100 border-r border-base-300 transform transition-transform duration-200 ${
          open ? "translate-x-0" : "-translate-x-full"
        } lg:translate-x-0`}
      >
        <div className="p-4 border-b border-base-300">
          <p className="font-bold">{roleLabel[role] || "User"} Panel</p>
          {school && <p className="text-xs opacity-60 truncate">{school.schoolName}</p>}
        </div>
        <ul className="menu p-2 gap-1">
          {links.map((link) => {
            const locked = link.feature && !hasFeature(link.feature);
            if (locked) {
              // Convenience only: the API refuses these requests anyway.
              return (
                <li key={link.to}>
                  {role === "admin" ? (
                    <NavLink to="/admin/subscription" onClick={onClose} className="opacity-60" title="Not included in your plan">
                      {link.icon}
                      {link.label}
                      <FiLock className="ml-auto" size={14} />
                    </NavLink>
                  ) : (
                    <span className="cursor-not-allowed opacity-40" title="Not included in your school's plan">
                      {link.icon}
                      {link.label}
                      <FiLock className="ml-auto" size={14} />
                    </span>
                  )}
                </li>
              );
            }
            return (
            <li key={link.to}>
              <NavLink
                to={link.to}
                onClick={onClose}
                className={({ isActive }) => (isActive ? "active" : "")}
              >
                {link.icon}
                {link.label}
              </NavLink>
            </li>
            );
          })}
        </ul>
      </aside>

      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
    </>
  );
}
