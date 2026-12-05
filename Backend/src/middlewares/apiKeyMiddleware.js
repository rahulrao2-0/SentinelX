import { pool } from "../config/db.js";

/**
 * Validate the x-api-key header against MySQL projects and attach req.project.
 */
export const apiKeyMiddleware = async (req, res, next) => {
  try {
    const apiKey = req.headers["x-api-key"]?.trim();
    if (!apiKey) {
      return res
        .status(401)
        .json({ success: false, message: "API Key is required in headers" });
    }

    const [rows] = await pool.execute(
      "SELECT id, name, api_key FROM projects WHERE api_key = ?",
      [apiKey]
    );
    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: "Invalid API Key" });
    }

    req.project = rows[0];
    next();
  } catch (err) {
    console.error("API key validation error:", err);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};
