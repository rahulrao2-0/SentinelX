import express from "express";
import {
  SignupProjectAdministrator,
  LoginUser,
  SignupProjectEngineer,
  LogoutUser,
  GetCurrentUser,
} from "../controllers/auth.js";
import { authenticateToken } from "../middlewares/authMiddleware.js";

const router = express.Router();

router.post("/SignupProjectAdministrator", SignupProjectAdministrator);
router.post("/LoginUser", LoginUser);
router.post("/SignupProjectEngineer", SignupProjectEngineer);
router.post("/logout", LogoutUser);
router.get("/me", authenticateToken, GetCurrentUser);

export default router;
