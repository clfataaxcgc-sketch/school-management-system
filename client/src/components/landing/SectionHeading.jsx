import Reveal from "./Reveal.jsx";

export default function SectionHeading({ eyebrow, title, description, align = "center" }) {
  const alignment = align === "center" ? "text-center mx-auto" : "text-left";
  return (
    <Reveal className={`max-w-2xl ${alignment} mb-12`}>
      {eyebrow && (
        <p className="text-sm font-semibold uppercase tracking-wider text-primary mb-2">{eyebrow}</p>
      )}
      <h2 className="text-3xl sm:text-4xl font-bold leading-tight">{title}</h2>
      {description && <p className="mt-4 text-base sm:text-lg opacity-70">{description}</p>}
    </Reveal>
  );
}
