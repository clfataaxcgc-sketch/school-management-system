import { TESTIMONIALS } from "../../data/landingContent.js";
import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";

// Renders only when real testimonials exist (see data/landingContent.js).
export default function Testimonials() {
  if (TESTIMONIALS.length === 0) return null;
  return (
    <section id="testimonials" className="bg-base-100 py-16 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading eyebrow="Testimonials" title="What schools say" />
        <div className="grid gap-6 md:grid-cols-3">
          {TESTIMONIALS.map((t, i) => (
            <Reveal key={t.name} delay={i * 80}>
              <figure className="h-full rounded-2xl border border-base-300 bg-base-100 p-6">
                <blockquote className="text-sm opacity-80">&ldquo;{t.quote}&rdquo;</blockquote>
                <figcaption className="mt-4 text-sm font-semibold">{t.name}<span className="block font-normal opacity-60">{t.role}, {t.school}</span></figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
