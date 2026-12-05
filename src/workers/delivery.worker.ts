import {
  claimNextDelivery,
  recoverExpiredDeliveries,
  getDeliveryDetails,
  completeDeliveryAttempt,
} from "../services/delivery.service.js";

import { sendWebhook } from "../services/webhook.service.js";
const POLL_INTERVAL = 1000;
const RECOVERY_INTERVAL = 10_000;

let isShuttingDown = false;
let lastRecoveryTime = 0;

// Asynchronous sleep
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Graceful shutdown handlers
process.on("SIGINT", () => {
  console.log("SIGINT received. Shutting down...");
  isShuttingDown = true;
});

process.on("SIGTERM", () => {
  console.log("SIGTERM received. Shutting down...");
  isShuttingDown = true;
});

async function startWorker(): Promise<void> {
  console.log("HookRelay delivery worker started");

  while (!isShuttingDown) {
    try {
      // 1. Recover expired deliveries periodically
      if (Date.now() - lastRecoveryTime >= RECOVERY_INTERVAL) {
        const recoveredCount = await recoverExpiredDeliveries();

        if (recoveredCount > 0) {
          console.log(
            `Recovered ${recoveredCount} expired deliveries`
          );
        }

        lastRecoveryTime = Date.now();
      }

      // 2. Claim the next available delivery
      const delivery = await claimNextDelivery();

      // 3. No delivery available
      if (!delivery) {
        await sleep(POLL_INTERVAL);
        continue;
      }

    console.log("Claimed delivery:", delivery.id);

const details = await getDeliveryDetails(
  delivery.id,
  delivery.tenant_id
);

if (!details) {
  console.error("Delivery details not found:", delivery.id);

  await completeDeliveryAttempt(delivery.id, {
    success: false,
    statusCode: null,
    responseBody: null,
    errorMessage: "Delivery details not found",
    latencyMs: 0,
  });

  continue;
}

const result = await sendWebhook({
  url: details.endpoint_url,
  eventId: details.event_id,
  secret: details.endpoint_secret,
  eventType: details.event_type,
  payload: details.payload,
});

const completion = await completeDeliveryAttempt(
  delivery.id,
  result
);

console.log("Delivery completed:", completion);

    } catch (error) {
      console.error("Worker encountered an error:", error);

      // Avoid continuously retrying a failing operation.
      await sleep(POLL_INTERVAL);
    }
  }

  console.log("HookRelay delivery worker stopped gracefully");
}

// Start the worker
startWorker().catch((error: unknown) => {
  console.error("Worker stopped unexpectedly:", error);
  process.exitCode = 1;
});
