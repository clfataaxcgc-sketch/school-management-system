import {
  FiUsers, FiUserCheck, FiHome, FiBookOpen, FiCalendar, FiAward,
  FiClipboard, FiBarChart2, FiMessageSquare, FiBell, FiSettings,
} from "react-icons/fi";
import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";

const FEATURES = [
  { icon: FiUsers, title: "Student Management", text: "Keep student records organised and linked to their classes, subjects and parents." },
  { icon: FiUserCheck, title: "Teacher Management", text: "Manage teaching staff and assign them to the classes and subjects they teach." },
  { icon: FiHome, title: "Parent Management", text: "Link parents to their children so families can follow progress at school." },
  { icon: FiBookOpen, title: "Class Management", text: "Create classes and subjects and organise who studies and teaches what." },
  { icon: FiCalendar, title: "Attendance Tracking", text: "Teachers record attendance in a few clicks; students and parents see the history." },
  { icon: FiAward, title: "Grade Management", text: "Record grades and view calculated summaries for each student and subject." },
  { icon: FiClipboard, title: "Assignments & Homework", text: "Publish assignments with attachments and collect student submissions." },
  { icon: FiBarChart2, title: "Reports & Analytics", text: "Dashboards and reports give administrators and teachers a clear overview." },
  { icon: FiMessageSquare, title: "Real-time Messaging", text: "Message people in your school instantly, with online presence." },
  { icon: FiBell, title: "Notifications", text: "Stay informed about assignments, grades and other school activity." },
  { icon: FiSettings, title: "School Administration", text: "Manage your school's profile and settings from a dedicated admin area." },
];

export default function Features() {
  return (
    <section id="features" className="bg-base-100 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Features"
          title="Everything a school needs, in one platform"
          description="From daily attendance to reports and messaging, each tool works together so information is entered once and available where it matters."
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={(i % 3) * 80}>
              <div className="h-full rounded-2xl border border-base-300 bg-base-100 p-6 transition hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg">
                <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon size={22} />
                </span>
                <h3 className="text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm opacity-70">{text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
