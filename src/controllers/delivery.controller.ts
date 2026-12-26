import type { Request, Response } from "express";

import { replayDelivery
  ,replayFailedDeliveries
  ,listDeliveries,
getDeliveryById,
getDeliveryAttempts} from "../services/delivery.service.js";
import { ApiError } from "../utils/api-error.js";

export async function replayDeliveryController(
  req: Request,
  res: Response
): Promise<void> {
  const tenantId = req.auth?.tenantId;
  const deliveryId = req.params.id;

  // 1. Verify authentication.
  if (!tenantId) {
    throw new ApiError(401, "Authentication required");
  }

  // 2. Validate delivery ID.
  if (
    typeof deliveryId !== "string" ||
    !/^[1-9]\d*$/.test(deliveryId)
  ) {
    throw new ApiError(400, "Valid delivery ID is required");
  }

  // 3. Call the service layer.
  const delivery = await replayDelivery(
    tenantId,
    deliveryId
  );

  // 4. Return the response.
  res.status(202).json({
    status: "success",
    message: "Delivery replay scheduled successfully",
    data: delivery,
  });
}
export async function replayFailedDeliveriesController(
    req: Request,
    res: Response
) {
    const tenantId = req.auth?.tenantId;
    const endpointId = req.params.id;

    if (!tenantId) {
        throw new ApiError(401, "Unauthorized");
    }

    if (
        typeof endpointId !== "string" ||
        !/^[1-9]\d*$/.test(endpointId)
    ) {
        throw new ApiError(400, "Valid endpoint ID required");
    }

    const result = await replayFailedDeliveries(
        tenantId,
        endpointId
    );

    return res.status(202).json({
        status: "success",
        message: "Bulk replay scheduled successfully",
        data: result
    });
}
export async function listDeliveriesController(
  req: Request,
  res: Response
): Promise<void> {
  const tenantId = req.auth?.tenantId;

  if (!tenantId) {
    throw new ApiError(401, "Authentication required");
  }

  const { status, endpointId, eventId, limit, offset } = req.query;

  const validStatuses = [
    "pending",
    "in_flight",
    "delivered",
    "dead",
  ] as const;

  if (
    status !== undefined &&
    (typeof status !== "string" ||
      !validStatuses.includes(status as (typeof validStatuses)[number]))
  ) {
    throw new ApiError(400, "Invalid delivery status");
  }

  function optionalId(value: unknown, name: string): string | undefined {
    if (value === undefined) return undefined;

    if (
      typeof value !== "string" ||
      !/^[1-9]\d*$/.test(value) ||
      BigInt(value) > 9223372036854775807n
    ) {
      throw new ApiError(400, `Valid ${name} is required`);
    }

    return value;
  }

  function integerParam(
    value: unknown,
    name: string,
    defaultValue: number,
    maximum: number
  ): number {
    if (value === undefined) return defaultValue;

    if (
      typeof value !== "string" ||
      !/^(0|[1-9]\d*)$/.test(value)
    ) {
      throw new ApiError(400, `Invalid ${name}`);
    }

    const parsed = Number(value);

    if (
      !Number.isSafeInteger(parsed) ||
      parsed > maximum ||
      (name === "limit" && parsed === 0)
    ) {
      throw new ApiError(400, `Invalid ${name}`);
    }

    return parsed;
  }
const validatedEndpointId = optionalId(endpointId, "endpoint ID");
const validatedEventId = optionalId(eventId, "event ID");

const deliveries = await listDeliveries(tenantId, {
  ...(status !== undefined && {
    status: status as "pending" | "in_flight" | "delivered" | "dead",
  }),
  ...(validatedEndpointId !== undefined && {
    endpointId: validatedEndpointId,
  }),
  ...(validatedEventId !== undefined && {
    eventId: validatedEventId,
  }),
  limit: integerParam(limit, "limit", 20, 100),
  offset: integerParam(offset, "offset", 0, Number.MAX_SAFE_INTEGER),
});

  res.status(200).json({
    status: "success",
    message: "Deliveries retrieved successfully",
    data: deliveries,
  });
}
export async function getDeliveryByIdController(
  req: Request,
  res: Response
): Promise<void> {
  const tenantId = req.auth?.tenantId;
  const deliveryId = req.params.id;

  if (!tenantId) {
    throw new ApiError(401, "Authentication required");
  }

  if (
    typeof deliveryId !== "string" ||
    !/^[1-9]\d*$/.test(deliveryId) ||
    BigInt(deliveryId) > 9223372036854775807n
  ) {
    throw new ApiError(400, "Valid delivery ID is required");
  }

  const delivery = await getDeliveryById(tenantId, deliveryId);

  if (!delivery) {
    throw new ApiError(404, "Delivery not found");
  }

  res.status(200).json({
    status: "success",
    message: "Delivery retrieved successfully",
    data: delivery,
  });
}
export async function getDeliveryAttemptsController(
  req: Request,
  res: Response
): Promise<void> {
  const tenantId = req.auth?.tenantId;
  const deliveryId = req.params.id;

  if (!tenantId) {
    throw new ApiError(401, "Authentication required");
  }

  if (
    typeof deliveryId !== "string" ||
    !/^[1-9]\d*$/.test(deliveryId) ||
    BigInt(deliveryId) > 9223372036854775807n
  ) {
    throw new ApiError(400, "Valid delivery ID is required");
  }

  const delivery = await getDeliveryById(tenantId, deliveryId);

  if (!delivery) {
    throw new ApiError(404, "Delivery not found");
  }

  const attempts = await getDeliveryAttempts(tenantId, deliveryId);

  res.status(200).json({
    status: "success",
    message: "Delivery attempts retrieved successfully",
    data: attempts,
  });
}