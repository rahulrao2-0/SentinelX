import express from "express";
import { authenticateToken } from "../middlewares/authMiddleware.js";
import { getIncidents, resolveIncident } from "../controllers/alerts.js";

const router = express.Router();

router.use(authenticateToken);

router.get("/", getIncidents);
router.patch("/:id/resolve", resolveIncident);

export default router;
