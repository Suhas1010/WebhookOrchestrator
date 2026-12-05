import { Router } from "express";

import {
  registerController,
  loginController,
  createApiKeyController,
  listApiKeysController,
  revokeApiKeyController,
} from "../controllers/auth.controller.js";

import { validateJson } from "../middleware/validate.js";

import {
  validateLoginBody,
  validateRegistrationBody,
} from "../middleware/auth.validation.js";

import { authenticateJwt } from "../middleware/auth.middleware.js";

const router = Router();

router.post(
  "/register",
  validateJson,
  validateRegistrationBody,
  registerController
);

router.post(
  "/login",
  validateJson,
  validateLoginBody,
  loginController
);

// API KEY MANAGEMENT

router.post(
  "/api-keys",
  authenticateJwt,
  createApiKeyController
);

router.get(
  "/api-keys",
  authenticateJwt,
  listApiKeysController
);

router.delete(
  "/api-keys/:id",
  authenticateJwt,
  revokeApiKeyController
);

export default router;