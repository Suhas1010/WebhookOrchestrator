
import type { Request, Response } from "express";

import {
  createSubscription,
  listEndpointSubscriptions,
  removeSubscription,
} from "../services/subscription.service.js";

import { ApiError } from "../utils/api-error.js";

// CREATE SUBSCRIPTION

export async function createSubscriptionController(
  req: Request,
  res: Response
) {
  const tenantId = req.auth?.tenantId;
  const endpointId = req.params.id;
  const { eventTypeId } = req.body;

  if (!tenantId) {
    throw new ApiError(401, "Authentication required");
  }

  if (typeof endpointId !== "string" || !endpointId.trim()) {
    throw new ApiError(400, "Valid endpoint ID is required");
  }

  if (
    typeof eventTypeId !== "string" ||
    !eventTypeId.trim()
  ) {
    throw new ApiError(400, "Valid event type ID is required");
  }

  const subscription = await createSubscription(
    tenantId,
    endpointId,
    eventTypeId
  );

  return res.status(201).json({
    success: true,
    message: "Endpoint subscribed successfully",
    data: subscription,
  });
}

// LIST ENDPOINT SUBSCRIPTIONS

export async function listEndpointSubscriptionsController(
  req: Request,
  res: Response
) {
  const tenantId = req.auth?.tenantId;
  const endpointId = req.params.id;

  if (!tenantId) {
    throw new ApiError(401, "Authentication required");
  }

  if (typeof endpointId !== "string" || !endpointId.trim()) {
    throw new ApiError(400, "Valid endpoint ID is required");
  }

  const subscriptions = await listEndpointSubscriptions(
    tenantId,
    endpointId
  );

  return res.status(200).json({
    success: true,
    count: subscriptions.length,
    data: subscriptions,
  });
}

// REMOVE SUBSCRIPTION

export async function removeSubscriptionController(
  req: Request,
  res: Response
) {
  const tenantId = req.auth?.tenantId;
  const endpointId = req.params.id;
  const eventTypeId = req.params.eventTypeId;

  if (!tenantId) {
    throw new ApiError(401, "Authentication required");
  }

  if (
    typeof endpointId !== "string" ||
    !endpointId.trim() ||
    typeof eventTypeId !== "string" ||
    !eventTypeId.trim()
  ) {
    throw new ApiError(400, "Valid endpoint ID and event type ID are required");
  }

  const subscription = await removeSubscription(
    tenantId,
    endpointId,
    eventTypeId
  );

  return res.status(200).json({
    success: true,
    message: "Subscription removed successfully",
    data: subscription,
  });
}
