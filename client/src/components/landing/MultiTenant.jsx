import { FiGlobe, FiDatabase, FiUserCheck, FiLock, FiLayers } from "react-icons/fi";
import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";

const POINTS = [
  { icon: FiGlobe, text: "Multiple schools use the same platform." },
  { icon: FiDatabase, text: "Each school has its own isolated data." },
  { icon: FiUserCheck, text: "Each school has its own administrator." },
  { icon: FiLock, text: "No school can access another school's data." },
  { icon: FiLayers, text: "The platform is managed centrally." },
];

export default function MultiTenant() {
  return (
    <section id="multi-tenant" className="bg-base-100 py-16 sm:py-24">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div>
          <SectionHeading
            align="left"
            eyebrow="Multi-tenant SaaS"
            title="One platform, many schools, completely separate data"
            description="Schools share the same platform without ever sharing information. Every record belongs to one school and is only visible to that school's users."
          />
          <ul className="space-y-4">
            {POINTS.map(({ icon: Icon, text }, i) => (
              <Reveal as="li" key={text} delay={i * 70} className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon />
                </span>
                <span>{text}</span>
              </Reveal>
            ))}
          </ul>
        </div>

        <Reveal delay={120}>
          <div className="rounded-2xl border border-base-300 bg-base-200 p-6" role="img" aria-label="Diagram: separate schools on one platform">
            <div className="mb-4 rounded-xl bg-primary p-3 text-center text-sm font-semibold text-primary-content">
              Central platform
            </div>
            <div className="grid grid-cols-3 gap-3">
              {["School A", "School B", "School C"].map((name) => (
                <div key={name} className="rounded-xl border-2 border-dashed border-primary/40 bg-base-100 p-3 text-center">
                  <FiLock className="mx-auto mb-1 text-primary" />
                  <p className="text-xs font-semibold">{name}</p>
                  <p className="mt-1 text-[11px] opacity-60">Own admin &amp; data</p>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
