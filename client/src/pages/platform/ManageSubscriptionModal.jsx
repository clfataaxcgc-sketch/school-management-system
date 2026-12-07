import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import platformService from "../../services/platformService.js";
import Modal from "../../components/common/Modal.jsx";

// Platform owner sets a school's plan by hand (e.g. a bank transfer or a deal).
// The server records a manual payment, updates the subscription and writes an audit log entry.
export default function ManageSubscriptionModal({ school, onClose, onDone }) {
  const [plans, setPlans] = useState([]);
  const [planSlug, setPlanSlug] = useState("");
  const [months, setMonths] = useState(1);
  const [complimentary, setComplimentary] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    platformService.getPlans().then((res) => {
      const active = res.plans.filter((p) => p.isActive);
      setPlans(active);
      setPlanSlug(active[0]?.slug || "");
    }).catch((e) => toast.error(e.message));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await platformService.setSchoolSubscription(school._id, { planSlug, months: Number(months), complimentary, note });
      toast.success("Subscription updated");
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Subscription: ${school.schoolName}`}>
      <form onSubmit={submit} className="space-y-3">
        <div className="form-control">
          <label className="label" htmlFor="ms-plan"><span className="label-text">Plan</span></label>
          <select id="ms-plan" className="select select-bordered w-full" value={planSlug} onChange={(e) => setPlanSlug(e.target.value)}>
            {plans.map((p) => <option key={p.slug} value={p.slug}>{p.name} (${p.monthlyPrice}/month)</option>)}
          </select>
        </div>
        <div className="form-control">
          <label className="label" htmlFor="ms-months"><span className="label-text">Months</span></label>
          <input id="ms-months" type="number" min="1" max="24" className="input input-bordered w-full" value={months} onChange={(e) => setMonths(e.target.value)} />
        </div>
        <label className="label cursor-pointer justify-start gap-3">
          <input type="checkbox" className="checkbox checkbox-sm" checked={complimentary} onChange={(e) => setComplimentary(e.target.checked)} />
          <span className="label-text">Complimentary (records a $0 payment)</span>
        </label>
        <div className="form-control">
          <label className="label" htmlFor="ms-note"><span className="label-text">Note (kept in the audit log)</span></label>
          <input id="ms-note" className="input input-bordered w-full" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={saving || !planSlug}>{saving ? <span className="loading loading-spinner loading-xs" /> : "Apply"}</button>
        </div>
      </form>
    </Modal>
  );
}
