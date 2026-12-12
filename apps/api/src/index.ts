import { createApp } from "./app.js";
import { config } from "./config.js";
import { getDb } from "./db/database.js";
import { sweepExpiredPolicies } from "./services/policyLifecycle.js";

getDb();
const app = createApp();

const server = app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      level: "info",
      msg: "InsureCore API listening",
      port: config.port,
      env: config.nodeEnv,
      docs: `http://localhost:${config.port}/api/docs`
    })
  );
});

// Housekeeping job: expire policies at most once per minute. Idempotent and safe to re-run.
const sweep = setInterval(() => {
  try {
    const changed = sweepExpiredPolicies();
    if (changed > 0) {
      console.log(JSON.stringify({ level: "info", msg: "policies.expired", count: changed }));
    }
  } catch (err) {
    console.error(JSON.stringify({ level: "error", msg: "policy_sweep_failed", error: err instanceof Error ? err.message : String(err) }));
  }
}, 60_000);

function shutdown(signal: string) {
  console.log(JSON.stringify({ level: "info", msg: "shutdown.started", signal }));
  clearInterval(sweep);
  server.close(() => {
    console.log(JSON.stringify({ level: "info", msg: "shutdown.complete" }));
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
