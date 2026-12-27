import cron from "node-cron";
import { processRecurring } from "./jobs/processRecurring";

console.log("[worker-service] started");

async function runRecurring() {
  try {
    await processRecurring();
  } catch (err) {
    console.error("[recurring] error:", err);
  }
}

// Recurrences are weekly/monthly/yearly, so a few runs a day are plenty.
// Running every minute kept the (Neon, serverless) database awake 24/7 and used up its compute quota.
void runRecurring();
cron.schedule("0 */6 * * *", runRecurring);
