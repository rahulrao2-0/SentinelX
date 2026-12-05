import jwt from "jsonwebtoken";
import "../config/env.js";

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) {
    throw new Error("JWT_SECRET is not configured in environment variables");
  }
  return secret;
};

/**
 * Create a signed JWT containing user identity and tenant projectId.
 */
export const createToken = (user) => {
  const payload = {
    id: user.id,
    email: user.email,
    role: user.role,
    projectId: user.projectId,
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: "1d" });
};

/**
 * Verify a JWT string and return its decoded payload, or null if invalid.
 */
export const verifyToken = (token) => {
  try {
    return jwt.verify(token, getJwtSecret());
  } catch {
    return null;
  }
};
