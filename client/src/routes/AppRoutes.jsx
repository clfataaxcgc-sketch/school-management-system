import { Routes, Route } from "react-router-dom";

import LandingPage from "../pages/landing/LandingPage.jsx";
import Login from "../pages/auth/Login.jsx";
import Register from "../pages/auth/Register.jsx";
import ForgotPassword from "../pages/auth/ForgotPassword.jsx";
import ResetPassword from "../pages/auth/ResetPassword.jsx";

import DashboardLayout from "../components/layout/DashboardLayout.jsx";
import ProtectedRoute from "./ProtectedRoute.jsx";
import RegistrationPayment from "../pages/auth/RegistrationPayment.jsx";
import RegistrationStatus from "../pages/auth/RegistrationStatus.jsx";

import AdminDashboard from "../pages/dashboards/AdminDashboard.jsx";
import TeacherDashboard from "../pages/dashboards/TeacherDashboard.jsx";
import StudentDashboard from "../pages/dashboards/StudentDashboard.jsx";
import ParentDashboard from "../pages/dashboards/ParentDashboard.jsx";

import Profile from "../pages/profile/Profile.jsx";
import ChangePassword from "../pages/profile/ChangePassword.jsx";
import Messages from "../pages/messages/Messages.jsx";

import StudentsManagement from "../pages/admin/StudentsManagement.jsx";
import TeachersManagement from "../pages/admin/TeachersManagement.jsx";
import ParentsManagement from "../pages/admin/ParentsManagement.jsx";
import ClassesManagement from "../pages/admin/ClassesManagement.jsx";
import SubjectsManagement from "../pages/admin/SubjectsManagement.jsx";
import AdminReports from "../pages/admin/Reports.jsx";
import SchoolSettings from "../pages/admin/SchoolSettings.jsx";
import PlatformDashboard from "../pages/platform/PlatformDashboard.jsx";
import PlatformSubscriptions from "../pages/platform/PlatformSubscriptions.jsx";
import PlatformPayments from "../pages/platform/PlatformPayments.jsx";
import PlatformPlans from "../pages/platform/PlatformPlans.jsx";
import PlatformActivity from "../pages/platform/PlatformActivity.jsx";
import PlatformEmail from "../pages/platform/PlatformEmail.jsx";
import PlatformRegistrations from "../pages/platform/PlatformRegistrations.jsx";
import Subscription from "../pages/admin/Subscription.jsx";
import Fees from "../pages/admin/Fees.jsx";
import MyFees from "../pages/student/MyFees.jsx";
import ActivityLog from "../pages/admin/ActivityLog.jsx";
import FeatureGate from "../components/subscription/FeatureGate.jsx";
import AcademicYears from "../pages/admin/AcademicYears.jsx";
import Timetable from "../pages/timetable/Timetable.jsx";
import ExamList from "../pages/exams/ExamList.jsx";
import ExamDetail from "../pages/exams/ExamDetail.jsx";
import MarksEntry from "../pages/exams/MarksEntry.jsx";
import ExamReport from "../pages/exams/ExamReport.jsx";

import TakeAttendance from "../pages/teacher/TakeAttendance.jsx";
import AssignmentsManagement from "../pages/teacher/AssignmentsManagement.jsx";
import GradesManagement from "../pages/teacher/GradesManagement.jsx";
import TeacherReports from "../pages/teacher/Reports.jsx";
import MyAttendance from "../pages/student/MyAttendance.jsx";
import MyAssignments from "../pages/student/MyAssignments.jsx";
import MyGrades from "../pages/student/MyGrades.jsx";
import ChildAttendance from "../pages/parent/ChildAttendance.jsx";
import ChildAssignments from "../pages/parent/ChildAssignments.jsx";
import ChildGrades from "../pages/parent/ChildGrades.jsx";

function Unauthorized() {
  return (
    <div className="min-h-screen flex items-center justify-center flex-col gap-2">
      <h1 className="text-3xl font-bold">403</h1>
      <p className="opacity-70">You don&apos;t have permission to view this page.</p>
    </div>
  );
}

function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center flex-col gap-2">
      <h1 className="text-3xl font-bold">404</h1>
      <p className="opacity-70">Page not found.</p>
    </div>
  );
}

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public SaaS landing page (no authentication required) */}
      <Route path="/" element={<LandingPage />} />

      {/* Public / auth routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/register/payment/:id" element={<RegistrationPayment />} />
      <Route path="/register/success/:id" element={<RegistrationStatus view="success" />} />
      <Route path="/register/failed/:id" element={<RegistrationStatus view="failed" />} />
      <Route path="/register/pending/:id" element={<RegistrationStatus view="pending" />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password/:token" element={<ResetPassword />} />
      <Route path="/unauthorized" element={<Unauthorized />} />

      {/* Shared protected routes (any authenticated role) */}
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/profile" element={<Profile />} />
          <Route path="/change-password" element={<ChangePassword />} />
        </Route>
      </Route>

      {/* Messages: school users only (the platform owner has no school) */}
      <Route element={<ProtectedRoute allowedRoles={["admin", "teacher", "student", "parent"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/messages" element={<FeatureGate feature="messaging" label="Messaging"><Messages /></FeatureGate>} />
        </Route>
      </Route>

      {/* Platform owner (SaaS owner) */}
      <Route element={<ProtectedRoute allowedRoles={["platform_owner"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/platform/dashboard" element={<PlatformDashboard />} />
          <Route path="/platform/subscriptions" element={<PlatformSubscriptions />} />
          <Route path="/platform/payments" element={<PlatformPayments />} />
          <Route path="/platform/plans" element={<PlatformPlans />} />
          <Route path="/platform/email" element={<PlatformEmail />} />
          <Route path="/platform/registrations" element={<PlatformRegistrations />} />
          <Route path="/platform/activity" element={<PlatformActivity />} />
        </Route>
      </Route>

      {/* Role-scoped dashboards */}
      <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/students" element={<FeatureGate feature="students" label="Student management"><StudentsManagement /></FeatureGate>} />
          <Route path="/admin/teachers" element={<FeatureGate feature="teachers" label="Teacher management"><TeachersManagement /></FeatureGate>} />
          <Route path="/admin/parents" element={<ParentsManagement />} />
          <Route path="/admin/classes" element={<FeatureGate feature="classes" label="Class management"><ClassesManagement /></FeatureGate>} />
          <Route path="/admin/subjects" element={<FeatureGate feature="subjects" label="Subject management"><SubjectsManagement /></FeatureGate>} />
          <Route path="/admin/activity" element={<ActivityLog />} />
          <Route path="/admin/fees" element={<FeatureGate feature="fees" label="Fee management"><Fees /></FeatureGate>} />
          <Route path="/admin/reports" element={<FeatureGate feature="basic_reports" label="Reports"><AdminReports /></FeatureGate>} />
          <Route path="/admin/subscription" element={<Subscription />} />
          <Route path="/admin/academic-years" element={<FeatureGate feature="academic_years" label="Academic years"><AcademicYears /></FeatureGate>} />
          <Route path="/admin/timetable" element={<FeatureGate feature="timetable" label="Timetable"><Timetable /></FeatureGate>} />
          <Route path="/admin/exams" element={<FeatureGate feature="exams" label="Examinations"><ExamList /></FeatureGate>} />
          <Route path="/admin/exams/:id" element={<FeatureGate feature="exams" label="Examinations"><ExamDetail /></FeatureGate>} />
          <Route path="/admin/exams/:id/papers/:paperId/marks" element={<FeatureGate feature="exams" label="Examinations"><MarksEntry /></FeatureGate>} />
          <Route path="/admin/exams/:id/report" element={<FeatureGate feature="exams" label="Examinations"><ExamReport /></FeatureGate>} />
          <Route path="/admin/school" element={<SchoolSettings />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={["teacher"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/teacher/dashboard" element={<TeacherDashboard />} />
          <Route path="/teacher/attendance" element={<FeatureGate feature="attendance" label="Attendance"><TakeAttendance /></FeatureGate>} />
          <Route path="/teacher/assignments" element={<FeatureGate feature="assignments" label="Assignments"><AssignmentsManagement /></FeatureGate>} />
          <Route path="/teacher/grades" element={<FeatureGate feature="grades" label="Grades"><GradesManagement /></FeatureGate>} />
          <Route path="/teacher/timetable" element={<FeatureGate feature="timetable" label="Timetable"><Timetable /></FeatureGate>} />
          <Route path="/teacher/exams" element={<FeatureGate feature="exams" label="Examinations"><ExamList /></FeatureGate>} />
          <Route path="/teacher/exams/:id" element={<FeatureGate feature="exams" label="Examinations"><ExamDetail /></FeatureGate>} />
          <Route path="/teacher/exams/:id/papers/:paperId/marks" element={<FeatureGate feature="exams" label="Examinations"><MarksEntry /></FeatureGate>} />
          <Route path="/teacher/exams/:id/report" element={<FeatureGate feature="exams" label="Examinations"><ExamReport /></FeatureGate>} />
          <Route path="/teacher/reports" element={<FeatureGate feature="basic_reports" label="Reports"><TeacherReports /></FeatureGate>} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={["student"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/student/dashboard" element={<StudentDashboard />} />
          <Route path="/student/attendance" element={<FeatureGate feature="attendance" label="Attendance"><MyAttendance /></FeatureGate>} />
          <Route path="/student/assignments" element={<FeatureGate feature="assignments" label="Assignments"><MyAssignments /></FeatureGate>} />
          <Route path="/student/timetable" element={<FeatureGate feature="timetable" label="Timetable"><Timetable /></FeatureGate>} />
          <Route path="/student/exams" element={<FeatureGate feature="exams" label="Examinations"><ExamList /></FeatureGate>} />
          <Route path="/student/exams/:id" element={<FeatureGate feature="exams" label="Examinations"><ExamDetail /></FeatureGate>} />
          <Route path="/student/fees" element={<FeatureGate feature="fees" label="Fees"><MyFees /></FeatureGate>} />
          <Route path="/student/grades" element={<FeatureGate feature="grades" label="Grades"><MyGrades /></FeatureGate>} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={["parent"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/parent/dashboard" element={<ParentDashboard />} />
          <Route path="/parent/attendance" element={<FeatureGate feature="attendance" label="Attendance"><ChildAttendance /></FeatureGate>} />
          <Route path="/parent/assignments" element={<FeatureGate feature="assignments" label="Assignments"><ChildAssignments /></FeatureGate>} />
          <Route path="/parent/timetable" element={<FeatureGate feature="timetable" label="Timetable"><Timetable /></FeatureGate>} />
          <Route path="/parent/exams" element={<FeatureGate feature="exams" label="Examinations"><ExamList /></FeatureGate>} />
          <Route path="/parent/exams/:id" element={<FeatureGate feature="exams" label="Examinations"><ExamDetail /></FeatureGate>} />
          <Route path="/parent/grades" element={<FeatureGate feature="grades" label="Grades"><ChildGrades /></FeatureGate>} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
