import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import Alert from "../../components/common/Alert.jsx";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import registrationService from "../../services/registrationService.js";

// view = "success" | "failed" | "pending". The page always trusts the SERVER's status, so opening
// /register/success/<id> by hand shows nothing unless the registration really is active.
export default function RegistrationStatus({ view }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [reg, setReg] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await registrationService.get(id);
      setReg(r);
      if (r.status === "active" && view !== "success") navigate(`/register/success/${id}`, { replace: true });
      else if (r.status !== "active" && view === "success") navigate(`/register/payment/${id}`, { replace: true });
      else if (view === "pending" && r.lastPaymentOutcome === "failed") navigate(`/register/failed/${id}`, { replace: true });
    } catch (e) { setError(e.message); }
  }, [id, view, navigate]);

  useEffect(() => {
    if (!registrationService.hasToken(id)) { setError("This registration session was not found in this browser."); return undefined; }
    load();
    if (view !== "pending") return undefined;
    const t = setInterval(load, 5000); // keep checking while the payment is unconfirmed
    return () => clearInterval(t);
  }, [id, view, load]);

  const resend = async () => {
    try {
      const res = await registrationService.resendCredentials(id);
      toast[res.emailDelivery.status === "sent" ? "success" : "error"](
        res.emailDelivery.status === "sent" ? "Login details sent again." : `Email not delivered: ${res.emailDelivery.error || "try again later"}`
      );
      load();
    } catch (e) { toast.error(e.message); }
  };

  if (!reg && !error) return <LoadingSpinner fullScreen />;
  const sent = reg?.credentialsEmail === "sent";
  return (
    <div className="min-h-screen flex items-center justify-center bg-base-200 px-4 py-8">
      <div className="card w-full max-w-md bg-base-100 shadow-xl"><div className="card-body text-center">
        <Alert message={error} />
        {reg && view === "success" && (
          <>
            <h1 className="text-2xl font-bold text-success">Payment received</h1>
            <p><strong>{reg.schoolName}</strong> is now active on the <strong>{reg.plan?.name}</strong> plan.</p>
            <p className="text-sm opacity-80">
              {sent ? `Your login details were sent to ${reg.adminEmail}. You will be asked to choose your own password at first sign-in.`
                : `We are sending your login details to ${reg.adminEmail}. If they do not arrive, resend them below.`}
            </p>
            {reg.payment?.reference && <p className="text-xs opacity-60">Payment reference: {reg.payment.reference}</p>}
            {!sent && <button className="btn btn-outline btn-sm" onClick={resend}>Send login details again</button>}
            <Link to="/login" className="btn btn-primary mt-2">Go to sign in</Link>
          </>
        )}
        {reg && view === "pending" && (
          <>
            <h1 className="text-2xl font-bold">Waiting for confirmation</h1>
            <span className="loading loading-spinner loading-lg mx-auto"></span>
            <p className="text-sm opacity-80">{reg.message || "Approve the payment on your phone. This page updates by itself."}</p>
            <p className="text-xs opacity-60">Your school is not active until the payment is confirmed. Your details are saved.</p>
            <button className="btn btn-outline btn-sm" onClick={load}>Check again</button>
          </>
        )}
        {reg && view === "failed" && (
          <>
            <h1 className="text-2xl font-bold text-error">Payment not completed</h1>
            <p className="text-sm">{reg.message || "The payment was cancelled or declined."}</p>
            <p className="text-xs opacity-70">Nothing was activated and your registration is still saved. You can try again.</p>
            <Link to={`/register/payment/${id}`} className="btn btn-primary">Try payment again</Link>
          </>
        )}
      </div></div>
    </div>
  );
}
