import { FiBarChart2 } from "react-icons/fi";
import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";
import { ANALYTICS_POINTS } from "../../data/landingContent.js";

// Illustration only (plain CSS shapes, no real data and no numbers).
const BARS = [35, 52, 44, 68, 58, 80, 72, 90];

export default function AnalyticsShowcase() {
  return (
    <section id="analytics" className="bg-base-100 py-16 sm:py-24">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
        <Reveal delay={100} className="order-2 lg:order-1">
          <div role="img" aria-label="Illustration of an analytics dashboard" className="rounded-2xl border border-base-300 bg-gradient-to-br from-primary/10 via-base-100 to-secondary/10 p-6 shadow-xl">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold"><FiBarChart2 className="text-primary" /> Attendance &amp; performance</div>
            <div className="flex h-44 items-end gap-2">
              {BARS.map((h, i) => (
                <div key={i} className="flex flex-1 flex-col justify-end gap-1">
                  <div className="rounded-t bg-primary/80" style={{ height: `${h}%` }} />
                  <div className="rounded-t bg-secondary/60" style={{ height: `${Math.max(20, h - 25)}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {[0, 1, 2].map((i) => <div key={i} className="h-10 rounded-lg bg-base-200" />)}
            </div>
          </div>
        </Reveal>
        <div className="order-1 lg:order-2">
          <SectionHeading align="left" eyebrow="Analytics & reporting" title="See how your school is really doing" description="Turn daily attendance and grades into clear charts and exportable reports." />
          <ul className="space-y-3">
            {ANALYTICS_POINTS.map((p, i) => (
              <Reveal as="li" key={p} delay={i * 70} className="flex items-center gap-3">
                <span className="h-2 w-2 shrink-0 rounded-full bg-gradient-to-r from-primary to-secondary" />{p}
              </Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
