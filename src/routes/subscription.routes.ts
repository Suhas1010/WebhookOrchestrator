import { Router } from "express";

import {
  createSubscriptionController,
  listEndpointSubscriptionsController,
  removeSubscriptionController,
} from "../controllers/subscription.controller.js";

import { authenticateApiKeyMiddleware } from "../middleware/auth.middleware.js";

const router = Router();

// CREATE SUBSCRIPTION
router.post(
  "/endpoints/:id/subscriptions",
  authenticateApiKeyMiddleware,
  createSubscriptionController
);

// LIST ENDPOINT SUBSCRIPTIONS
router.get(
  "/endpoints/:id/subscriptions",
  authenticateApiKeyMiddleware,
  listEndpointSubscriptionsController
);

// REMOVE SUBSCRIPTION
router.delete(
  "/endpoints/:id/subscriptions/:eventTypeId",
  authenticateApiKeyMiddleware,
  removeSubscriptionController
);

export default router;
