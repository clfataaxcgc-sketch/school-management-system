import { FAQS } from "../../data/landingContent.js";
import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";

export default function Faq() {
  return (
    <section id="faq" className="bg-base-100 py-16 sm:py-24">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <SectionHeading eyebrow="FAQ" title="Frequently asked questions" />
        <Reveal className="space-y-3">
          {FAQS.map((f, i) => (
            <div key={f.q} className="collapse collapse-arrow rounded-xl border border-base-300 bg-base-100">
              <input type="radio" name="faq" defaultChecked={i === 0} aria-label={f.q} />
              <div className="collapse-title font-semibold">{f.q}</div>
              <div className="collapse-content text-sm opacity-80"><p>{f.a}</p></div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
