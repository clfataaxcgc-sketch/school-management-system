// Production-safe initialisation: makes sure the three launch plans exist.
//
//   npm run seed:plans
//
// IDEMPOTENT: only inserts plans that are missing (matched by slug). Running it
// again creates no duplicates and never overwrites plans edited by the platform
// owner. It does not touch schools, users or passwords.
import "dotenv/config";
import mongoose from "mongoose";
import SubscriptionPlan from "../models/SubscriptionPlan.js";
import { ensureDefaultPlans, syncNewFeatures } from "../services/subscriptionService.js";

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const before = await SubscriptionPlan.countDocuments();
  await ensureDefaultPlans();
  const after = await SubscriptionPlan.countDocuments();
  console.log(`Plans in database: ${after} (${after - before} added)`);
  // Databases seeded before examinations / timetable / academic years existed:
  //   npm run seed:plans -- --sync-features
  // adds those feature keys to the default plans (additive only, never removes a feature).
  if (process.argv.includes("--sync-features")) {
    const changed = await syncNewFeatures();
    console.log(`Feature sync: ${changed} plan(s) updated`);
  }
};

run()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
