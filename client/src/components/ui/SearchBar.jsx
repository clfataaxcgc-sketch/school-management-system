import { FiSearch } from "react-icons/fi";

export default function SearchBar({ value, onChange, placeholder = "Search…", className = "" }) {
  return (
    <label className={`input input-bordered flex items-center gap-2 ${className}`}>
      <FiSearch className="opacity-50" />
      <input
        type="search"
        className="grow"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </label>
  );
}
