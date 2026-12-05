import pool from "../db/pool.js";
import { ApiError } from "../utils/api-error.js";

// CHECK POSTGRES UNIQUE CONSTRAINT ERROR

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

// CREATE SUBSCRIPTION

export async function createSubscription(
  tenantId: string,
  endpointId: string,
  eventTypeId: string
) {
  // i. Verify that the endpoint belongs to this tenant.

  const endpointResult = await pool.query(
    `SELECT id
     FROM endpoints
     WHERE id = $1
       AND tenant_id = $2
       AND deleted_at IS NULL`,
    [endpointId, tenantId]
  );

  if (endpointResult.rows.length === 0) {
    throw new ApiError(404, "Endpoint not found");
  }

  // ii. Verify that the event type belongs to this tenant.

  const eventTypeResult = await pool.query(
    `SELECT id
     FROM event_types
     WHERE id = $1
       AND tenant_id = $2`,
    [eventTypeId, tenantId]
  );

  if (eventTypeResult.rows.length === 0) {
    throw new ApiError(404, "Event type not found");
  }

  // iii. Create the subscription.

  try {
    const result = await pool.query(
      `INSERT INTO endpoint_subscriptions (
         tenant_id,
         endpoint_id,
         event_type_id
       )
       VALUES ($1, $2, $3)
       RETURNING tenant_id, endpoint_id, event_type_id`,
      [tenantId, endpointId, eventTypeId]
    );

    return result.rows[0];

  } catch (error: unknown) {
    if (isUniqueViolation(error)) {
      throw new ApiError(
        409,
        "Endpoint is already subscribed to this event type"
      );
    }

    throw error;
  }
}

// LIST SUBSCRIPTIONS FOR AN ENDPOINT

export async function listEndpointSubscriptions(
  tenantId: string,
  endpointId: string
) {
  // i. Verify that the endpoint belongs to this tenant.

  const endpointResult = await pool.query(
    `SELECT id
     FROM endpoints
     WHERE id = $1
       AND tenant_id = $2
       AND deleted_at IS NULL`,
    [endpointId, tenantId]
  );

  if (endpointResult.rows.length === 0) {
    throw new ApiError(404, "Endpoint not found");
  }

  // ii. Retrieve all event types subscribed to by this endpoint.

  const result = await pool.query(
    `SELECT
       es.endpoint_id,
       es.event_type_id,
       et.name AS event_type
     FROM endpoint_subscriptions es
     JOIN event_types et
       ON et.id = es.event_type_id
      AND et.tenant_id = es.tenant_id
     WHERE es.tenant_id = $1
       AND es.endpoint_id = $2
     ORDER BY et.name ASC`,
    [tenantId, endpointId]
  );

  return result.rows;
}

// REMOVE SUBSCRIPTION

export async function removeSubscription(
  tenantId: string,
  endpointId: string,
  eventTypeId: string
) {
  const result = await pool.query(
    `DELETE FROM endpoint_subscriptions
     WHERE tenant_id = $1
       AND endpoint_id = $2
       AND event_type_id = $3
     RETURNING endpoint_id, event_type_id`,
    [tenantId, endpointId, eventTypeId]
  );

  if (result.rows.length === 0) {
    throw new ApiError(404, "Subscription not found");
  }

  return result.rows[0];
}
