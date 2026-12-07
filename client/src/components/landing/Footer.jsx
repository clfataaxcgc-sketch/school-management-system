import { Link } from "react-router-dom";

const PRODUCT = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#multi-tenant", label: "Multi-school" },
  { href: "#roles", label: "User roles" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
];

export default function Footer() {
  return (
    <footer className="border-t border-base-300 bg-base-200">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
        <div>
          <p className="flex items-center gap-2 text-lg font-bold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-content">S</span>
            School Management
          </p>
          <p className="mt-3 max-w-xs text-sm opacity-70">
            A multi-school SaaS platform for managing students, teachers, parents, classes,
            attendance, grades and communication.
          </p>
        </div>

        <div>
          <h3 className="mb-3 font-semibold">Navigate</h3>
          <ul className="space-y-2 text-sm opacity-80">
            {PRODUCT.map((l) => (
              <li key={l.href}><a href={l.href} className="hover:text-primary">{l.label}</a></li>
            ))}
            <li><Link to="/login" className="hover:text-primary">Login</Link></li>
            <li><Link to="/register" className="hover:text-primary">Register your school</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="mb-3 font-semibold">Contact</h3>
          <p className="text-sm opacity-80">
            Schools can register directly on the platform. For help, existing users should contact
            their school administrator.
          </p>
        </div>
      </div>
      <div className="border-t border-base-300 py-4 text-center text-xs opacity-60">
        &copy; {new Date().getFullYear()} School Management Platform. All rights reserved.
      </div>
    </footer>
  );
}
