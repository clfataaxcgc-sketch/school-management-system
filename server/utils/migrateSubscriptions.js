// One-time (idempotent) script for databases that already have schools created
// BEFORE subscriptions existed. Without a subscription a school is blocked by the
// subscription middleware, so run this once after upgrading:
//
//   npm run migrate:subscriptions                      # trial of "professional"
//   node utils/migrateSubscriptions.js --plan=basic --days=30
//
// Each existing school without a subscription gets a TRIAL of the chosen plan, so
// nobody is locked out on upgrade day and nobody gets a free paid plan forever.
// Schools that already have a subscription are left untouched.
import "dotenv/config";
import mongoose from "mongoose";
import School from "../models/School.js";
import SchoolSubscription from "../models/SchoolSubscription.js";
import { ensureDefaultPlans, getActivePlanBySlug, recordHistory } from "../services/subscriptionService.js";
import { addDays } from "./subscriptionRules.js";
import { reconcileUsage } from "../services/usageService.js";

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split("=")[1] : fallback;
};

const run = async () => {
  const planSlug = arg("plan", "professional");
  const days = Number(arg("days", 14));
  if (!Number.isInteger(days) || days < 1) throw new Error("--days must be a whole number >= 1");

  await mongoose.connect(process.env.MONGO_URI);
  await ensureDefaultPlans();
  const plan = await getActivePlanSlugOrThrow(planSlug);

  let created = 0;
  for await (const school of School.find().select("_id")) {
    if (await SchoolSubscription.exists({ schoolId: school._id })) continue;
    const now = new Date();
    const subscription = await SchoolSubscription.create({
      schoolId: school._id, planId: plan._id, status: "trialing", startDate: now,
      endDate: addDays(now, days), nextBillingDate: addDays(now, days), paymentStatus: "trial",
    });
    await recordHistory({
      schoolId: school._id, subscriptionId: subscription._id, newPlanId: plan._id, action: "trial_started",
      changedByType: "system", newStatus: "trialing", note: `Migration: ${days}-day trial of ${plan.name}`,
    });
    await reconcileUsage(school._id);
    created += 1;
  }
  console.log(`Created ${created} trial subscription(s) on the ${plan.name} plan.`);
};

const getActivePlanSlugOrThrow = async (slug) => {
  const plan = await getActivePlanBySlug(slug);
  if (!plan) throw new Error(`Plan "${slug}" does not exist or is inactive`);
  return plan;
};

run()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
