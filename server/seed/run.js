// Usage (from /server):
//   npm run seed          plans + demo schools + demo data   (development only)
//   npm run seed:plans    the 3 subscription plans            (safe in production, idempotent)
//   npm run seed:schools  demo schools + admins + subscriptions only
//   npm run seed:demo     everything demo (schools, people, classes, exams, timetables...)
//   npm run seed:clear -- --confirm   delete ONLY schools flagged isDemo (development only)
// Extra flag: --allow-remote  (only for a throw-away non-local development database)
import "dotenv/config";
import mongoose from "mongoose";
import { assertSafeToSeed } from "./guard.js";
import { seedSchools, seedDemo, clearDemo, seedStats, DEMO_PASSWORD, DEMO_SCHOOLS, DEMO_OWNER_EMAIL } from "./demoData.js";

const command = process.argv[2];
const flags = process.argv.slice(3);
const allowRemote = flags.includes("--allow-remote");

const printAccounts = () => {
  console.log("\nDemo accounts (LOCAL TESTING ONLY - password for all: " + DEMO_PASSWORD + ")");
  console.log(`  platform owner : ${DEMO_OWNER_EMAIL}`);
  for (const s of DEMO_SCHOOLS) {
    console.log(`  ${s.name.padEnd(30)} admin@${s.key}.demo.test | teacher1@${s.key}.demo.test | student1@${s.key}.demo.test | parent1@${s.key}.demo.test   [${s.plan}, ${s.state}]`);
  }
};

const main = async () => {
  if (!["all", "schools", "demo", "clear"].includes(command)) {
    console.error("Usage: node seed/run.js <all|schools|demo|clear> [--confirm] [--allow-remote]");
    process.exit(1);
  }
  assertSafeToSeed({ allowRemote });
  if (command === "clear" && !flags.includes("--confirm")) {
    console.error("seed:clear deletes every DEMO school and its data. Re-run with --confirm:  npm run seed:clear -- --confirm");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Connected to ${mongoose.connection.host}/${mongoose.connection.name}`);

  if (command === "clear") {
    const removed = await clearDemo();
    console.log("Removed (demo data only):");
    Object.entries(removed).forEach(([name, n]) => console.log(`  ${name.padEnd(18)} ${n}`));
    return;
  }

  if (command === "schools") await seedSchools();
  else await seedDemo();
  console.log(`\nDone. Created ${seedStats.created} record(s); ${seedStats.existing} already existed (nothing duplicated).`);
  printAccounts();
};

main()
  .catch((err) => {
    console.error("Seed failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
