import express from "express";
import { authenticateToken } from "../middlewares/authMiddleware.js";
import {
  getIncidents,
  analyzeIncident,
  resolveIncident,
} from "../controllers/alerts.js";

const router = express.Router();

router.use(authenticateToken);

router.get("/", getIncidents);
router.post("/:id/analyze", analyzeIncident);
router.patch("/:id/resolve", resolveIncident);

export default router;
