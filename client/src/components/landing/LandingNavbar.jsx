import { useState } from "react";
import { Link } from "react-router-dom";
import { FiMenu, FiX } from "react-icons/fi";
import ThemeSwitcher from "../common/ThemeSwitcher.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { getDashboardPath } from "../../utils/roleRedirect.js";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#analytics", label: "Analytics" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
];

export default function LandingNavbar() {
  const [open, setOpen] = useState(false);
  const { isAuthenticated, role } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-base-300 bg-base-100/90 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a href="#top" className="flex items-center gap-2 text-lg font-bold">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-content">S</span>
          <span>School Management</span>
        </a>

        <ul className="hidden items-center gap-6 text-sm font-medium lg:flex">
          {NAV_LINKS.map((l) => (
            <li key={l.href}>
              <a href={l.href} className="opacity-70 transition hover:text-primary hover:opacity-100">
                {l.label}
              </a>
            </li>
          ))}
        </ul>

        <div className="hidden items-center gap-2 lg:flex">
          <ThemeSwitcher />
          {isAuthenticated ? (
            <Link to={getDashboardPath(role)} className="btn btn-primary btn-sm">
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm">Login</Link>
              <Link to="/register" className="btn btn-primary btn-sm">Get Started</Link>
            </>
          )}
        </div>

        <div className="flex items-center lg:hidden"><ThemeSwitcher /></div>
        <button
          type="button"
          className="btn btn-ghost btn-square lg:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <FiX size={22} /> : <FiMenu size={22} />}
        </button>
      </nav>

      {open && (
        <div className="border-t border-base-300 bg-base-100 px-4 pb-4 lg:hidden">
          <ul className="flex flex-col py-2">
            {NAV_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} onClick={() => setOpen(false)} className="block py-2 text-sm font-medium">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            {isAuthenticated ? (
              <Link to={getDashboardPath(role)} className="btn btn-primary flex-1">Go to dashboard</Link>
            ) : (
              <>
                <Link to="/login" className="btn btn-outline flex-1">Login</Link>
                <Link to="/register" className="btn btn-primary flex-1">Get Started</Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
