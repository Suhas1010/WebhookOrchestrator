import { Router } from "express";

import {
  replayDeliveryController,
  listDeliveriesController,
  getDeliveryByIdController,
  getDeliveryAttemptsController
} from "../controllers/delivery.controller.js";

import { authenticateJwt } from "../middleware/auth.middleware.js";

const router = Router();

// LIST DELIVERIES
router.get(
  "/",
  authenticateJwt,
  listDeliveriesController
);

// GET ONE DELIVERY
router.get(
  "/:id",
  authenticateJwt,
  getDeliveryByIdController
);

// REPLAY ONE DELIVERY
router.post(
  "/:id/replay",
  authenticateJwt,
  replayDeliveryController
);
// GET ATTEMPT HISTORY FOR ONE DELIVERY
router.get(
  "/:id/attempts",
  authenticateJwt,
  getDeliveryAttemptsController
);

export default router;