import type { PoolClient } from "pg";
import pool from "../db/pool.js";
import type { WebhookResult } from "./webhook.service.js";
import { ApiError } from "../utils/api-error.js";
interface ClaimedDelivery {
  id: string;
  event_id: string;
  tenant_id: string;
  endpoint_id: string;
  attempt_count: number;
  locked_until: Date;
}
interface DeliveryDetails {
  delivery_id: string;
  event_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  endpoint_url: string;
  endpoint_secret: string;
}
interface DeliveryCompletion {
  status: "delivered" | "pending" | "dead";
  attemptNumber: number;
  retryDelaySeconds: number | null;
}
interface ReplayedDelivery {
  id: string;
  event_id: string;
  endpoint_id: string;
  status: "pending";
  attempt_count: number;
  next_attempt_at: Date;
}
const RETRY_DELAYS = [
  30,      // After attempt 1
  120,     // After attempt 2
  600,     // After attempt 3
  3600,    // After attempt 4
  21600,   // After attempt 5
  86400,   // After attempt 6
];
const MAX_ATTEMPTS = 7;
export async function claimNextDelivery(): Promise<ClaimedDelivery | null> {
  const client: PoolClient = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Find and lock one eligible delivery.
    const result = await client.query<{
      id: string;
    }>(
      `
        SELECT id
        FROM deliveries
        WHERE status = 'pending'
          AND next_attempt_at <= NOW()
        ORDER BY next_attempt_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `
    );

    // 2. No available delivery.
const firstRow = result.rows[0];

if (!firstRow) {
  await client.query("COMMIT");
  return null;
}

const deliveryId = firstRow.id;
    // 3. Mark the delivery as in_flight and assign a lock expiry.
    const updateResult = await client.query<ClaimedDelivery>(
      `
        UPDATE deliveries
        SET status = 'in_flight',
            locked_until = NOW() + INTERVAL '60 seconds'
        WHERE id = $1
        RETURNING
          id,
          event_id,
          tenant_id,
          endpoint_id,
          attempt_count,
          locked_until
      `,
      [deliveryId]
    );

    // 4. Commit and release the row lock.
    await client.query("COMMIT");

    return updateResult.rows[0]!;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function recoverExpiredDeliveries(): Promise<number> {
  const result = await pool.query(
    `
      UPDATE deliveries
      SET status = 'pending',
          locked_until = NULL,
          next_attempt_at = NOW()
      WHERE status = 'in_flight'
        AND locked_until <= NOW()
    `
  );

  return result.rowCount ?? 0;
}

export async function getDeliveryDetails(
  deliveryId: string,
  tenantId: string
): Promise<DeliveryDetails | null> {
  const result = await pool.query<DeliveryDetails>(
    `
      SELECT
        d.id AS delivery_id,
        et.name AS event_type,
        e.payload,
        ep.url AS endpoint_url,
        e.id AS event_id,
        ep.secret AS endpoint_secret
      FROM deliveries d
      JOIN events e
        ON d.event_id = e.id
       AND d.tenant_id = e.tenant_id
      JOIN event_types et
        ON e.event_type_id = et.id
       AND e.tenant_id = et.tenant_id
      JOIN endpoints ep
        ON d.endpoint_id = ep.id
       AND d.tenant_id = ep.tenant_id
      WHERE d.id = $1
        AND d.tenant_id = $2
    `,
    [deliveryId, tenantId]
  );

  return result.rows[0] ?? null;
}


export async function completeDeliveryAttempt(
  deliveryId: string,
  result: WebhookResult
): Promise<DeliveryCompletion> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Lock the delivery and read its current attempt count.
    const deliveryResult = await client.query<{
      attempt_count: number;
      status: string;
    }>(
      `
        SELECT attempt_count, status
        FROM deliveries
        WHERE id = $1
        FOR UPDATE
      `,
      [deliveryId]
    );

    const delivery = deliveryResult.rows[0];

    if (!delivery || delivery.status !== "in_flight") {
      throw new Error(`Delivery ${deliveryId} is not in flight`);
    }

    const attemptNumber = delivery.attempt_count + 1;

    // 2. Record this HTTP attempt.
    await client.query(
      `
        INSERT INTO delivery_attempts (
          delivery_id,
          status_code,
          latency_ms,
          response_body,
          error_message
        )
        VALUES ($1, $2, $3, $4, $5)
      `,
      [
        deliveryId,
        result.statusCode,
        result.latencyMs,
        result.responseBody?.slice(0, 2000) ?? null,
        result.errorMessage,
      ]
    );

    // 3. Successful HTTP response.
    if (result.success) {
      await client.query(
        `
          UPDATE deliveries
          SET status = 'delivered',
              attempt_count = $2,
              last_status_code = $3,
              delivered_at = NOW(),
              locked_until = NULL
          WHERE id = $1
        `,
        [deliveryId, attemptNumber, result.statusCode]
      );

      await client.query("COMMIT");

      return {
        status: "delivered",
        attemptNumber,
        retryDelaySeconds: null,
      };
    }

    // 4. Maximum attempts reached.
    if (attemptNumber >= MAX_ATTEMPTS) {
      await client.query(
        `
          UPDATE deliveries
          SET status = 'dead',
              attempt_count = $2,
              last_status_code = $3,
              locked_until = NULL
          WHERE id = $1
        `,
        [deliveryId, attemptNumber, result.statusCode]
      );

      await client.query("COMMIT");

      return {
        status: "dead",
        attemptNumber,
        retryDelaySeconds: null,
      };
    }

    // 5. Calculate retry delay with +/-20% jitter.
    const baseDelay = RETRY_DELAYS[attemptNumber - 1]!;
    const jitteredDelay = Math.round(
      baseDelay * (0.8 + Math.random() * 0.4)
    );

    // 6. Schedule the next attempt.
    await client.query(
      `
        UPDATE deliveries
        SET status = 'pending',
            attempt_count = $2,
            last_status_code = $3,
            next_attempt_at = NOW() + ($4 * INTERVAL '1 second'),
            locked_until = NULL
        WHERE id = $1
      `,
      [deliveryId, attemptNumber, result.statusCode, jitteredDelay]
    );

    await client.query("COMMIT");

    return {
      status: "pending",
      attemptNumber,
      retryDelaySeconds: jitteredDelay,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function replayDelivery(
  tenantId: string,
  deliveryId: string
): Promise<ReplayedDelivery> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Find and lock the delivery.
    const result = await client.query<{
      status: string;
    }>(
      `
        SELECT status
        FROM deliveries
        WHERE id = $1
          AND tenant_id = $2
        FOR UPDATE
      `,
      [deliveryId, tenantId]
    );

    const delivery = result.rows[0];

    // 2. Check whether the delivery exists.
    if (!delivery) {
      throw new ApiError(404, "Delivery not found");
    }

    // 3. Only dead deliveries can be replayed.
    if (delivery.status !== "dead") {
      throw new ApiError(
        409,
        "Only dead deliveries can be replayed"
      );
    }

    // 4. Reset the delivery.
    const updateResult = await client.query<ReplayedDelivery>(
      `
        UPDATE deliveries
        SET status = 'pending',
            attempt_count = 0,
            next_attempt_at = NOW(),
            locked_until = NULL,
            last_status_code = NULL,
            delivered_at = NULL
        WHERE id = $1
          AND tenant_id = $2
        RETURNING
          id,
          event_id,
          endpoint_id,
          status,
          attempt_count,
          next_attempt_at
      `,
      [deliveryId, tenantId]
    );

    // 5. Commit the transaction.
    await client.query("COMMIT");

    return updateResult.rows[0]!;

  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function replayFailedDeliveries(
    tenantId: string,
    endpointId: string
) {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const endpoint = await client.query(
            `SELECT id
             FROM endpoints
             WHERE id = $1 AND tenant_id = $2`,
            [endpointId, tenantId]
        );

        if (endpoint.rowCount === 0) {
            throw new ApiError(404, "Endpoint not found");
        }

        const result = await client.query(
            `UPDATE deliveries
             SET
                 status = 'pending',
                 attempt_count = 0,
                 next_attempt_at = NOW(),
                 locked_until = NULL,
                 last_status_code = NULL,
                 delivered_at = NULL
             WHERE endpoint_id = $1
                 AND tenant_id = $2
                 AND status = 'dead'
             RETURNING id`,
            [endpointId, tenantId]
        );

        await client.query("COMMIT");

        return {
            endpointId,
            replayedCount: result.rowCount
        };

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
}
type DeliveryFilters = {
  status?: "pending" | "in_flight" | "delivered" | "dead";
  endpointId?: string;
  eventId?: string;
  limit: number;
  offset: number;
};

export async function listDeliveries(
  tenantId: string,
  filters: DeliveryFilters
) {
  const conditions: string[] = ["d.tenant_id = $1"];
  const values: (string | number)[] = [tenantId];

  if (filters.status) {
    values.push(filters.status);
    conditions.push(`d.status = $${values.length}`);
  }

  if (filters.endpointId) {
    values.push(filters.endpointId);
    conditions.push(`d.endpoint_id = $${values.length}`);
  }

  if (filters.eventId) {
    values.push(filters.eventId);
    conditions.push(`d.event_id = $${values.length}`);
  }

  values.push(filters.limit);
  const limitIndex = values.length;

  values.push(filters.offset);
  const offsetIndex = values.length;

  const result = await pool.query(
    `
    SELECT
      d.id,
      d.event_id,
      d.endpoint_id,
      d.status,
      d.attempt_count,
      d.next_attempt_at,
      d.last_status_code,
      d.delivered_at
    FROM deliveries d
    WHERE ${conditions.join(" AND ")}
    ORDER BY d.id DESC
    LIMIT $${limitIndex}
    OFFSET $${offsetIndex}
    `,
    values
  );

  return result.rows;
}
export async function getDeliveryById(
  tenantId: string,
  deliveryId: string
) {
  const result = await pool.query(
    `
    SELECT
      id,
      event_id,
      endpoint_id,
      status,
      attempt_count,
      next_attempt_at,
      last_status_code,
      delivered_at
    FROM deliveries
    WHERE id = $1
      AND tenant_id = $2
    `,
    [deliveryId, tenantId]
  );

  return result.rows[0] ?? null;
}
export async function getDeliveryAttempts(
  tenantId: string,
  deliveryId: string
) {
  const result = await pool.query(
    `
      SELECT
        da.id,
        da.delivery_id,
        da.status_code,
        da.latency_ms,
        da.response_body,
        da.error_message,
        da.attempted_at
      FROM delivery_attempts da
      JOIN deliveries d
        ON da.delivery_id = d.id
      WHERE d.id = $1
        AND d.tenant_id = $2
      ORDER BY da.attempted_at DESC, da.id DESC
    `,
    [deliveryId, tenantId]
  );

  return result.rows;
}