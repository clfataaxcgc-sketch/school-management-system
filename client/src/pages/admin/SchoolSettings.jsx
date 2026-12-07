import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext.jsx";
import schoolService from "../../services/schoolService.js";
import Alert from "../../components/common/Alert.jsx";
import UpgradePrompt from "../../components/subscription/UpgradePrompt.jsx";
import { useSubscription } from "../../context/SubscriptionContext.jsx";

// The school admin edits the school profile here (name, address, phone, logo url).
// The school email and the status cannot be changed from this page.
export default function SchoolSettings() {
  const { school, setSchool } = useAuth();
  const { hasFeature } = useSubscription();
  const canBrand = hasFeature("custom_branding");
  const [serverError, setServerError] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm();

  useEffect(() => {
    if (school) {
      reset({
        schoolName: school.schoolName,
        schoolAddress: school.schoolAddress || "",
        phone: school.phone || "",
        logo: school.logo || "",
        feeCurrency: school.feeCurrency || "USD",
      });
    }
  }, [school, reset]);

  const onSubmit = async (data) => {
    setServerError("");
    try {
      // The logo is sent only when the plan allows custom branding (the server checks too).
      const payload = canBrand ? data : { ...data, logo: undefined };
      const res = await schoolService.updateMine(payload);
      setSchool(res.school);
      toast.success("School profile saved");
    } catch (err) {
      setServerError(err.message);
    }
  };

  return (
    <div className="max-w-xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold mb-1">School Settings</h1>
        <p className="opacity-70">Update your school&apos;s profile</p>
      </div>

      <div className="card bg-base-100 shadow">
        <form className="card-body space-y-3" onSubmit={handleSubmit(onSubmit)}>
          <Alert message={serverError} />

          <div className="form-control">
            <label className="label"><span className="label-text">School Email</span></label>
            <input className="input input-bordered w-full" value={school?.schoolEmail || ""} disabled readOnly />
          </div>

          <div className="form-control">
            <label className="label"><span className="label-text">School Name</span></label>
            <input
              className={`input input-bordered w-full ${errors.schoolName ? "input-error" : ""}`}
              {...register("schoolName", { required: "School name is required" })}
            />
            {errors.schoolName && <span className="text-error text-xs mt-1">{errors.schoolName.message}</span>}
          </div>

          <div className="form-control">
            <label className="label"><span className="label-text">Address</span></label>
            <input className="input input-bordered w-full" {...register("schoolAddress")} />
          </div>

          <div className="form-control">
            <label className="label"><span className="label-text">Phone</span></label>
            <input className="input input-bordered w-full" {...register("phone")} />
          </div>

          <div className="form-control">
            <label className="label"><span className="label-text">Fee currency (3-letter code, e.g. USD)</span></label>
            <input className="input input-bordered w-full uppercase" maxLength={3} {...register("feeCurrency")} />
            <span className="label-text-alt mt-1 opacity-60">Used for your school&apos;s own invoices. Platform subscription prices are always in USD.</span>
          </div>

          <div className="form-control">
            <label className="label"><span className="label-text">Logo URL (optional)</span></label>
            <input className="input input-bordered w-full" placeholder="https://..." disabled={!canBrand} {...register("logo")} />
            {!canBrand && <div className="mt-2"><UpgradePrompt compact title="Custom branding is an Enterprise feature" /></div>}
          </div>

          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? <span className="loading loading-spinner loading-sm"></span> : "Save"}
          </button>
        </form>
      </div>
    </div>
  );
}
