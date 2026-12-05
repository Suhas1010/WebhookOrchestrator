import { createHmac } from "node:crypto";
export interface WebhookResult {
  success: boolean;
  statusCode: number | null;
  responseBody: string | null;
  errorMessage: string | null;
  latencyMs: number;
}

interface SendWebhookOptions {
  url: string;
  eventId: string;
  secret: string;
  eventType: string;
  payload: Record<string, unknown>;
}

const REQUEST_TIMEOUT = 10_000;

export async function sendWebhook({
  url,
  eventId,
  secret,
  eventType,
  payload,
}: SendWebhookOptions): Promise<WebhookResult> {
  const startTime = Date.now();

  const timestamp = Math.floor(Date.now() / 1000).toString();

  const rawBody = JSON.stringify({
    event: eventType,
    data: payload,
  });

  const signature = createHmac("sha256", secret)
    .update(`${eventId}.${timestamp}.${rawBody}`)
    .digest("hex");

  try {
    const response = await fetch(url, {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/json",
        "X-HookRelay-Id": eventId,
        "X-HookRelay-Timestamp": timestamp,
        "X-HookRelay-Signature": `v1=${signature}`,
      },
      body: rawBody,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });

    const responseBody = await response.text();

    return {
      success: response.ok,
      statusCode: response.status,
      responseBody: responseBody.slice(0, 5000),
      errorMessage: response.ok
        ? null
        : `HTTP request failed with status ${response.status}`,
      latencyMs: Date.now() - startTime,
    };
  } catch (error) {
    return {
      success: false,
      statusCode: null,
      responseBody: null,
      errorMessage: error instanceof Error ? error.message : "Unknown error",
      latencyMs: Date.now() - startTime,
    };
  }
}