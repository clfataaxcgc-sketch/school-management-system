import SectionHeading from "./SectionHeading.jsx";
import Reveal from "./Reveal.jsx";

const STEPS = [
  { title: "A school registers", text: "A school signs up on the platform through the registration page." },
  { title: "It gets its own account and administrator", text: "The school receives its own workspace with an administrator account." },
  { title: "The administrator sets things up", text: "The administrator manages students, teachers, classes and parents." },
  { title: "Teachers run the classroom", text: "Teachers manage attendance, assignments and grades." },
  { title: "Students and parents log in", text: "Students and parents access their own information, and only theirs." },
  { title: "Every school stays separate", text: "Each school's data remains isolated and secure from all other schools." },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-base-200 py-16 sm:py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="How it works"
          title="From registration to daily school life"
          description="Getting a school up and running follows a simple path."
        />
        <ol className="grid gap-5 md:grid-cols-2">
          {STEPS.map((s, i) => (
            <Reveal as="li" key={s.title} delay={(i % 2) * 100}>
              <div className="flex h-full gap-4 rounded-2xl bg-base-100 p-5 shadow-sm">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-content">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold">{s.title}</h3>
                  <p className="mt-1 text-sm opacity-70">{s.text}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}
