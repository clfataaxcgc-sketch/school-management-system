import { useState } from "react";
import toast from "react-hot-toast";
import { FiMail } from "react-icons/fi";
import adminService from "../../services/adminService.js";

// Shown only while the user still has a temporary password (has never set their own). Sends the
// login details again; a failed email can simply be tried again later.
export default function ResendCredentialsButton({ user }) {
  const [busy, setBusy] = useState(false);
  if (!user?.mustChangePassword) return null;

  const resend = async () => {
    setBusy(true);
    try {
      const res = await adminService.resendCredentials(user._id);
      if (res.emailDelivery.status === "sent") toast.success(`Login details sent to ${user.email}`);
      else toast.error(`Email not delivered: ${res.emailDelivery.error || "try again later"}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button className="btn btn-ghost btn-xs" onClick={resend} disabled={busy} title="Send login details again" aria-label="Send login details again">
      {busy ? <span className="loading loading-spinner loading-xs"></span> : <FiMail />}
    </button>
  );
}
