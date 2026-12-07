import { FiBookOpen, FiUsers, FiMessageSquare, FiCheck } from "react-icons/fi";
import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";
import { MANAGEMENT_GROUPS } from "../../data/landingContent.js";

const ICONS = [FiBookOpen, FiUsers, FiMessageSquare];

export default function ManagementFeatures() {
  return (
    <section id="management" className="bg-base-200 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading eyebrow="School management" title="Everything your school does every day" description="Three areas, one connected system." />
        <div className="grid gap-6 md:grid-cols-3">
          {MANAGEMENT_GROUPS.map((g, i) => {
            const Icon = ICONS[i];
            return (
              <Reveal key={g.title} delay={i * 90}>
                <div className="h-full rounded-2xl border border-base-300 bg-base-100 p-6">
                  <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-secondary text-primary-content"><Icon size={22} /></span>
                  <h3 className="text-lg font-semibold">{g.title}</h3>
                  <ul className="mt-3 space-y-2 text-sm">
                    {g.items.map((t) => <li key={t} className="flex gap-2 opacity-80"><FiCheck className="mt-0.5 shrink-0 text-success" />{t}</li>)}
                  </ul>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
