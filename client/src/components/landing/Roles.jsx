import { FiSettings, FiBookOpen, FiUser, FiHome } from "react-icons/fi";
import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";

const ROLES = [
  { icon: FiSettings, name: "School Admin", items: ["Manage students, teachers, parents and classes", "Configure school settings", "View reports and dashboards"] },
  { icon: FiBookOpen, name: "Teacher", items: ["Take attendance", "Create assignments and review submissions", "Record grades and message students"] },
  { icon: FiUser, name: "Student", items: ["View own attendance and grades", "See assignments and submit work", "Receive notifications and messages"] },
  { icon: FiHome, name: "Parent", items: ["Follow a child's attendance", "See assignments and grades", "Stay in touch with the school"] },
];

export default function Roles() {
  return (
    <section id="roles" className="bg-base-200 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="User roles"
          title="The right tools for every person"
          description="Each role gets its own dashboard and only sees what it needs."
        />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ROLES.map(({ icon: Icon, name, items }, i) => (
            <Reveal key={name} delay={i * 80}>
              <div className="h-full rounded-2xl bg-base-100 p-6 shadow-sm">
                <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-secondary/10 text-secondary">
                  <Icon size={24} />
                </span>
                <h3 className="text-lg font-semibold">{name}</h3>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm opacity-75">
                  {items.map((t) => <li key={t}>{t}</li>)}
                </ul>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
