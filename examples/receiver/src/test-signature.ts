import { createHmac } from "node:crypto";
const eventId = "test-006";
const SECRET = "wrong-secret-123";
const timestamp = (
  Math.floor(Date.now() / 1000)
).toString();

const body = JSON.stringify({
  orderId: 105,
  amount: 3500
});

const signature = createHmac("sha256", SECRET)
  .update(`${eventId}.${timestamp}.${body}`)
  .digest("hex");
const response = await fetch("http://localhost:4000/webhook", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-HookRelay-Id": eventId,
    "X-HookRelay-Timestamp": timestamp,
    "X-HookRelay-Signature": `v1=${signature}`
  },
  body: body
});

console.log("Status:", response.status);
console.log("Response:", await response.text());