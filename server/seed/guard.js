// Safety checks for the development / demo seeds. Production setup (the plans) is a separate
// command (`npm run seed:plans`) and does not use this guard because it only inserts missing plans.

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "mongo", "host.docker.internal"];

export const hostOf = (uri = "") => {
  const m = uri.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]+@)?([^/:?,]+)/i);
  return m ? m[1].toLowerCase() : "";
};

// Pure: returns the reasons NOT to run (empty list = safe). Unit-tested.
export const getSeedProblems = ({ nodeEnv, mongoUri, allowRemote = false }) => {
  const problems = [];
  if (nodeEnv === "production") problems.push("NODE_ENV is 'production'. Demo seeds and seed:clear never run in production.");
  if (!mongoUri) problems.push("MONGO_URI is not set.");
  const host = hostOf(mongoUri);
  if (host && !LOCAL_HOSTS.includes(host) && !allowRemote) {
    problems.push(`MONGO_URI points to "${host}", which is not a local database. Pass --allow-remote only if this is a throw-away development database.`);
  }
  return problems;
};

export const assertSafeToSeed = ({ allowRemote = false } = {}) => {
  const problems = getSeedProblems({ nodeEnv: process.env.NODE_ENV, mongoUri: process.env.MONGO_URI, allowRemote });
  if (problems.length) {
    console.error("\nRefusing to run:\n - " + problems.join("\n - ") + "\n");
    process.exit(1);
  }
};
