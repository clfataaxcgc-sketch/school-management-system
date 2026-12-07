import { SCHOOL_TYPES } from "../../data/landingContent.js";
import Reveal from "./Reveal.jsx";

// Honest "built for" strip: school types, not invented customer logos.
export default function TrustedBy() {
  return (
    <section aria-label="Who it is for" className="border-y border-base-300 bg-base-200/50 py-8">
      <Reveal className="mx-auto max-w-7xl px-4 text-center sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-wider opacity-60">Built for schools of every size</p>
        <ul className="mt-4 flex flex-wrap justify-center gap-x-8 gap-y-2 text-lg font-semibold opacity-70">
          {SCHOOL_TYPES.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </Reveal>
    </section>
  );
}
