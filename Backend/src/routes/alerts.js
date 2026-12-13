import express from "express";
import { authenticateToken } from "../middlewares/authMiddleware.js";
import {
  getAlertRules,
  createAlertRule,
  toggleAlertRule,
  deleteAlertRule,
} from "../controllers/alerts.js";

const router = express.Router();

router.use(authenticateToken);

router.get("/", getAlertRules);
router.post("/", createAlertRule);
router.patch("/:id/toggle", toggleAlertRule);
router.delete("/:id", deleteAlertRule);

export default router;
