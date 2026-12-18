
import express from "express";
import { createHmac, timingSafeEqual } from "node:crypto";

const app = express();
const PORT = 4000;

const SECRET = process.env.HOOKRELAY_ENDPOINT_SECRET;

if (!SECRET) {
  throw new Error("HOOKRELAY_ENDPOINT_SECRET environment variable is missing");
}

app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
    const eventId = req.header("X-HookRelay-Id");
    const timestamp = req.header("X-HookRelay-Timestamp");
    const receivedSignature = req.header("X-HookRelay-Signature");

    if (!eventId || !timestamp || !receivedSignature) {
      return res.status(400).json({
        success: false,
        message: "Missing webhook signature headers",
      });
    }
   if (!/^\d+$/.test(timestamp)) {
  return res.status(400).json({
    success: false,
    message: "Invalid timestamp",
  });
}

const currentTime = Math.floor(Date.now() / 1000);
const requestTime = Number(timestamp);

if (
  !Number.isSafeInteger(requestTime) ||
  Math.abs(currentTime - requestTime) > 300
) {
  return res.status(401).json({
    success: false,
    message: "Expired or invalid webhook timestamp",
  });
}
    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Invalid request body",
      });
    }

    if (!/^v1=[a-f0-9]{64}$/i.test(receivedSignature)) {
      return res.status(401).json({
        success: false,
        message: "Invalid signature format",
      });
    }

    const rawBody = req.body as Buffer;

    const expectedSignature = createHmac("sha256", SECRET)
      .update(`${eventId}.${timestamp}.`)
      .update(rawBody)
      .digest("hex");

    const receivedHash = Buffer.from(receivedSignature.slice(3), "hex");
    const expectedHash = Buffer.from(expectedSignature, "hex");

    const isValid = timingSafeEqual(expectedHash, receivedHash);

    if (!isValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid webhook signature",
      });
    }

    console.log("Webhook signature verified successfully!");

    return res.status(200).json({
      success: true,
      message: "Signature verified",
    });
  }
);

app.listen(PORT, () => {
  console.log(`Sample receiver running on port ${PORT}`);
});
