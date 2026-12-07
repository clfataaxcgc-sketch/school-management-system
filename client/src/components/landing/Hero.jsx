import { Link } from "react-router-dom";
import { FiArrowRight, FiCheck } from "react-icons/fi";
import Reveal from "./Reveal.jsx";
import DashboardPreview from "./DashboardPreview.jsx";

const POINTS = ["Students, teachers, parents and classes in one platform", "Strictly separate data for every school", "Attendance, grades, assignments and real-time messaging"];

export default function Hero() {
  return (
    <section id="top" className="relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-32 left-1/2 h-[28rem] w-[60rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-primary/25 via-secondary/20 to-accent/25 blur-3xl" />
      </div>
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-2 lg:px-8 lg:py-28">
        <Reveal>
          <span className="badge badge-primary badge-outline mb-4">The school management platform</span>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
            Run your school with{" "}
            <span className="bg-gradient-to-r from-primary via-secondary to-accent bg-clip-text text-transparent">clarity and control</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg opacity-75">
            One secure, multi-school platform for administration, teaching and communication. Simple monthly plans that
            grow with your school.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/register" className="btn btn-primary btn-lg">Get Started <FiArrowRight /></Link>
            <a href="#features" className="btn btn-outline btn-lg">Explore Features</a>
          </div>
          <ul className="mt-8 space-y-2 text-sm">
            {POINTS.map((p) => (
              <li key={p} className="flex items-center gap-2 opacity-80"><FiCheck className="shrink-0 text-success" /> {p}</li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={150} className="landing-float"><DashboardPreview /></Reveal>
      </div>
    </section>
  );
}
