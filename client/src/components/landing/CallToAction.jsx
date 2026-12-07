import { Link } from "react-router-dom";
import { FiArrowRight } from "react-icons/fi";
import Reveal from "./Reveal.jsx";

export default function CallToAction() {
  return (
    <section className="bg-base-100 px-4 pb-16 sm:px-6 sm:pb-24 lg:px-8">
      <Reveal className="mx-auto max-w-5xl rounded-3xl bg-gradient-to-br from-primary to-secondary px-6 py-14 text-center text-primary-content sm:px-12">
        <h2 className="text-3xl font-bold sm:text-4xl">Give your school the platform it deserves</h2>
        <p className="mx-auto mt-4 max-w-2xl opacity-90">
          Register your school, get your own administrator account and start managing students,
          teachers and classes today.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/register" className="btn btn-lg border-0 bg-base-100 text-base-content hover:bg-base-200">
            Register your school <FiArrowRight />
          </Link>
          <Link to="/login" className="btn btn-lg btn-outline border-primary-content text-primary-content hover:bg-primary-content hover:text-primary">
            Login
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
