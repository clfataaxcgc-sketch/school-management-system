import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Alert from "../../components/common/Alert.jsx";
import LoadingSpinner from "../../components/common/LoadingSpinner.jsx";
import registrationService from "../../services/registrationService.js";

// Checkout: shows the chosen plan, price and billing period, then asks the payer's mobile wallet
// (EVC Plus / ZAAD / SAHAL ...) to approve the payment. The browser never decides whether the
// payment worked: it only shows what the server reports.
export default function RegistrationPayment() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [reg, setReg] = useState(null);
  const [account, setAccount] = useState("");
  const [error, setError] = useState("");
  const [paying, setPaying] = useState(false);

  const go = (r) => {
    if (r.status === "active") navigate(`/register/success/${id}`, { replace: true });
    else if (r.payment?.status === "pending" || r.lastPaymentOutcome === "pending") navigate(`/register/pending/${id}`, { replace: true });
    else if (r.lastPaymentOutcome === "failed") navigate(`/register/failed/${id}`, { replace: true });
  };

  useEffect(() => {
    if (!registrationService.hasToken(id)) { setError("This registration session was not found in this browser. Please start again."); return; }
    registrationService.get(id).then((r) => { setReg(r); if (r.status === "active" || r.activationPending) go(r); }).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const onPay = async (e) => {
    e.preventDefault();
    setError(""); setPaying(true);
    try {
      go(await registrationService.pay(id, account, crypto.randomUUID()));
    } catch (err) {
      setError(err.message);
    } finally {
      setPaying(false);
    }
  };

  if (!reg && !error) return <LoadingSpinner fullScreen />;
  return (
    <div className="min-h-screen flex items-center justify-center bg-base-200 px-4 py-8">
      <div className="card w-full max-w-md bg-base-100 shadow-xl">
        <div className="card-body">
          <h1 className="text-2xl font-bold text-center">Complete your payment</h1>
          <Alert message={error} />
          {reg && (
            <>
              <div className="rounded-lg bg-base-200 p-4 text-sm space-y-1">
                <div className="flex justify-between"><span className="opacity-70">School</span><strong>{reg.schoolName}</strong></div>
                <div className="flex justify-between"><span className="opacity-70">Plan</span><strong>{reg.plan?.name}</strong></div>
                <div className="flex justify-between"><span className="opacity-70">Billing</span><strong>every {reg.plan?.billingPeriod}</strong></div>
                <div className="flex justify-between text-base"><span className="opacity-70">Total due now</span><strong>${reg.plan?.price} {reg.plan?.currency}</strong></div>
              </div>
              <form onSubmit={onPay} className="space-y-3 mt-2">
                <div className="form-control">
                  <label className="label" htmlFor="payer"><span className="label-text">Mobile wallet number (EVC Plus, ZAAD, SAHAL)</span></label>
                  <input id="payer" inputMode="tel" placeholder="061 512 3456" className="input input-bordered w-full" value={account} onChange={(e) => setAccount(e.target.value)} required disabled={paying} />
                </div>
                <button className="btn btn-primary w-full" disabled={paying || !account}>
                  {paying ? <><span className="loading loading-spinner loading-sm"></span> Waiting for approval on your phone…</> : `Pay $${reg.plan?.price}`}
                </button>
                <p className="text-xs opacity-70 text-center">You will get a prompt on your phone to approve the payment. Your school is activated only after the payment is confirmed.</p>
              </form>
            </>
          )}
          <p className="text-center text-sm mt-2"><Link to="/register" className="link link-primary">Back to registration</Link></p>
        </div>
      </div>
    </div>
  );
}
