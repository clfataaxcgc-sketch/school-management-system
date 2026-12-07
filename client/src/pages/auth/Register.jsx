import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import Alert from "../../components/common/Alert.jsx";
import subscriptionService from "../../services/subscriptionService.js";
import registrationService from "../../services/registrationService.js";

// A school signs up here. The backend creates the school AND its first admin
// account. After that, the admin signs in and creates teachers, students and
// parents from the admin panel - there is no public sign-up for those roles.
export default function Register() {
  const navigate = useNavigate();
  const [serverError, setServerError] = useState("");
  const [searchParams] = useSearchParams();
  const [plans, setPlans] = useState([]);
  // Plans are loaded from the server; the choice is validated again on the server.
  const [planSlug, setPlanSlug] = useState(searchParams.get("plan") || "");
  useEffect(() => {
    subscriptionService.getPlans().then((res) => setPlans(res.plans)).catch(() => {});
  }, []);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm();

  const onSubmit = async (data) => {
    setServerError("");
    try {
      if (!planSlug) { setServerError("Please choose a plan"); return; }
      // Nothing is created yet: the registration is saved as PENDING until the payment is confirmed.
      const res = await registrationService.start({ ...data, planSlug });
      toast.success("Details saved. Complete the payment to activate your school.");
      navigate(`/register/payment/${res.registration.id}`);
    } catch (err) {
      setServerError(err.message);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-base-200 px-4 py-8">
      <div className="card w-full max-w-lg bg-base-100 shadow-xl">
        <div className="card-body">
          <h1 className="text-2xl font-bold text-center mb-1">Register Your School</h1>
          <p className="text-center text-sm opacity-70 mb-4">
            Choose a plan and enter your details, then pay to activate your school.
            Your login details are emailed to the admin address after the payment is confirmed.
          </p>

          <Alert message={serverError} />

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3 mt-2">
            {plans.length > 0 && (
              <div className="form-control">
                <label className="label" htmlFor="reg-plan"><span className="label-text">Subscription plan</span></label>
                <select id="reg-plan" required className="select select-bordered w-full" value={planSlug} onChange={(e) => setPlanSlug(e.target.value)}>
                  <option value="">Select a plan…</option>
                  {plans.map((p) => (
                    <option key={p.slug} value={p.slug}>{p.name} — ${p.monthlyPrice}/month</option>
                  ))}
                </select>
              </div>
            )}

            <h2 className="font-semibold text-sm uppercase opacity-60">School</h2>

            <div className="form-control">
              <label className="label">
                <span className="label-text">School Name</span>
              </label>
              <input
                className={`input input-bordered w-full ${errors.schoolName ? "input-error" : ""}`}
                {...register("schoolName", { required: "School name is required" })}
              />
              {errors.schoolName && (
                <span className="text-error text-xs mt-1">{errors.schoolName.message}</span>
              )}
            </div>

            <div className="form-control">
              <label className="label">
                <span className="label-text">School Email</span>
              </label>
              <input
                type="email"
                className={`input input-bordered w-full ${errors.schoolEmail ? "input-error" : ""}`}
                {...register("schoolEmail", { required: "School email is required" })}
              />
              {errors.schoolEmail && (
                <span className="text-error text-xs mt-1">{errors.schoolEmail.message}</span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="form-control">
                <label className="label">
                  <span className="label-text">School Address</span>
                </label>
                <input className="input input-bordered w-full" {...register("schoolAddress")} />
              </div>
              <div className="form-control">
                <label className="label">
                  <span className="label-text">Phone</span>
                </label>
                <input className="input input-bordered w-full" {...register("phone")} />
              </div>
            </div>

            <h2 className="font-semibold text-sm uppercase opacity-60 pt-2">Admin account</h2>

            <div className="grid grid-cols-2 gap-3">
              <div className="form-control">
                <label className="label">
                  <span className="label-text">First Name</span>
                </label>
                <input
                  className={`input input-bordered w-full ${errors.firstName ? "input-error" : ""}`}
                  {...register("firstName", { required: "Required" })}
                />
              </div>
              <div className="form-control">
                <label className="label">
                  <span className="label-text">Last Name</span>
                </label>
                <input
                  className={`input input-bordered w-full ${errors.lastName ? "input-error" : ""}`}
                  {...register("lastName", { required: "Required" })}
                />
              </div>
            </div>

            <div className="form-control">
              <label className="label">
                <span className="label-text">Admin Email</span>
              </label>
              <input
                type="email"
                className={`input input-bordered w-full ${errors.email ? "input-error" : ""}`}
                {...register("email", { required: "Email is required" })}
              />
              {errors.email && (
                <span className="text-error text-xs mt-1">{errors.email.message}</span>
              )}
            </div>

            <button type="submit" className="btn btn-primary w-full" disabled={isSubmitting}>
              {isSubmitting ? <span className="loading loading-spinner loading-sm"></span> : "Continue to payment"}
            </button>
          </form>

          <p className="text-center text-sm mt-4">
            Already registered?{" "}
            <Link to="/login" className="link link-primary">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
