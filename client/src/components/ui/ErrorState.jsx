import { FiAlertTriangle } from "react-icons/fi";

export default function ErrorState({ message = "Something went wrong.", onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-box border border-error/30 bg-error/5 p-6 text-center">
      <FiAlertTriangle className="text-error" size={24} />
      <p className="text-sm">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-sm btn-outline" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
