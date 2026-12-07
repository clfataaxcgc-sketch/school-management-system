import { FiSun, FiMoon, FiMonitor } from "react-icons/fi";
import { useTheme } from "../../context/ThemeContext.jsx";

const OPTIONS = [
  { value: "light", label: "Light", icon: FiSun },
  { value: "dark", label: "Dark", icon: FiMoon },
  { value: "system", label: "System", icon: FiMonitor },
];

// Dropdown with Light / Dark / System. Used in the landing navbar and the dashboard navbar.
export default function ThemeSwitcher({ className = "" }) {
  const { theme, preference, setPreference } = useTheme();
  const Current = theme === "dark" ? FiMoon : FiSun;

  return (
    <div className={`dropdown dropdown-end ${className}`}>
      <label tabIndex={0} className="btn btn-ghost btn-circle" aria-label="Change theme">
        <Current size={20} />
      </label>
      <ul tabIndex={0} className="menu menu-sm dropdown-content z-[60] mt-3 w-40 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <li key={value}>
            <button
              type="button"
              className={preference === value ? "active" : ""}
              onClick={() => {
                setPreference(value);
                document.activeElement?.blur();
              }}
            >
              <Icon /> {label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
