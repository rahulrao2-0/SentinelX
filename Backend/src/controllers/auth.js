import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../config/db.js";
import { createToken } from "../utils/jwt.js";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 24 * 60 * 60 * 1000,
};

const normalizeUser = (record) => ({
  id: record.id,
  name: record.name,
  email: record.email,
  role: record.role,
  projectId: record.projectId,
  projectName: record.projectName,
  apiKey: record.apiKey,
});

/**
 * Issue a JWT accessToken cookie and return a consistent user payload.
 */
const issueAuthSession = (res, statusCode, message, record) => {
  const user = normalizeUser(record);
  const token = createToken(user);

  res.cookie("accessToken", token, COOKIE_OPTIONS);

  return res.status(statusCode).json({
    message,
    user,
    token,
    ...user,
  });
};

/**
 * Verify password against bcrypt hash, upgrading legacy plaintext rows transparently.
 */
const verifyAndMaybeUpgradePassword = async (plainPassword, storedHash, userId) => {
  if (storedHash.startsWith("$2")) {
    return bcrypt.compare(plainPassword, storedHash);
  }

  if (plainPassword !== storedHash) {
    return false;
  }

  const upgradedHash = await bcrypt.hash(plainPassword, 10);
  await pool.execute("UPDATE users SET password_hash = ? WHERE id = ?", [
    upgradedHash,
    userId,
  ]);
  return true;
};

export const SignupProjectAdministrator = async (req, res) => {
  const name = req.body.name?.trim();
  const projectName = req.body.projectName?.trim();
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;

  if (!name || !projectName || !email || !password) {
    return res.status(400).json({ message: "All fields are required" });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [existingUser] = await connection.execute(
      "SELECT id FROM users WHERE LOWER(email) = ?",
      [email]
    );

    if (existingUser.length > 0) {
      await connection.rollback();
      return res.status(409).json({ message: "User with this email already exists" });
    }

    const projectId = `proj_${uuidv4()}`;
    const projectSlug =
      projectName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "proj";
    const apiKey = `sk_${projectSlug}_${uuidv4().slice(0, 12)}`;
    const passwordHash = await bcrypt.hash(password, 10);

    await connection.execute(
      "INSERT INTO projects (id, name, api_key) VALUES (?, ?, ?)",
      [projectId, projectName, apiKey]
    );

    const [result] = await connection.execute(
      "INSERT INTO users (name, project_id, email, password_hash, role) VALUES (?, ?, ?, ?, ?)",
      [name, projectId, email, passwordHash, "admin"]
    );

    if (result.affectedRows === 0) {
      await connection.rollback();
      return res.status(500).json({ message: "Failed to create user" });
    }

    await connection.commit();

    return issueAuthSession(
      res,
      201,
      "Project and administrator created successfully",
      {
        id: result.insertId,
        name,
        email,
        role: "admin",
        projectId,
        projectName,
        apiKey,
      }
    );
  } catch (err) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackErr) {
        console.error("Rollback error:", rollbackErr);
      }
    }
    console.error("SignupProjectAdministrator error:", err);
    return res.status(500).json({ message: "Internal server error" });
  } finally {
    if (connection) {
      connection.release();
    }
  }
};

export const SignupProjectEngineer = async (req, res) => {
  const name = req.body.name?.trim();
  const projectLookup = (req.body.projectId || req.body.projectKey || "").trim();
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;

  if (!name || !projectLookup || !email || !password) {
    return res.status(400).json({ message: "All fields are required" });
  }

  try {
    const [projectRows] = await pool.execute(
      "SELECT id, name, api_key FROM projects WHERE id = ? OR api_key = ?",
      [projectLookup, projectLookup]
    );

    if (projectRows.length === 0) {
      return res
        .status(404)
        .json({ message: "Project not found for the given Project ID or API Key" });
    }

    const project = projectRows[0];

    const [existingUser] = await pool.execute(
      "SELECT id FROM users WHERE LOWER(email) = ?",
      [email]
    );
    if (existingUser.length > 0) {
      return res.status(409).json({ message: "User with this email already exists" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute(
      "INSERT INTO users (name, project_id, email, password_hash, role) VALUES (?, ?, ?, ?, ?)",
      [name, project.id, email, passwordHash, "engineer"]
    );

    if (result.affectedRows === 0) {
      return res.status(500).json({ message: "Failed to create user" });
    }

    return issueAuthSession(res, 201, "Project engineer created successfully", {
      id: result.insertId,
      name,
      email,
      role: "engineer",
      projectId: project.id,
      projectName: project.name,
      apiKey: project.api_key,
    });
  } catch (err) {
    console.error("SignupProjectEngineer error:", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const LoginUser = async (req, res) => {
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  try {
    const query = `
      SELECT
        u.id,
        u.name,
        u.email,
        u.role,
        u.password_hash,
        u.project_id,
        p.name AS project_name,
        p.api_key
      FROM users u
      JOIN projects p ON u.project_id = p.id
      WHERE LOWER(u.email) = ?
    `;
    const [rows] = await pool.execute(query, [email]);
    const user = rows[0];

    if (!user) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    const isPasswordValid = await verifyAndMaybeUpgradePassword(
      password,
      user.password_hash,
      user.id
    );
    if (!isPasswordValid) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    return issueAuthSession(res, 200, "Login successful", {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      projectId: user.project_id,
      projectName: user.project_name,
      apiKey: user.api_key,
    });
  } catch (err) {
    console.error("LoginUser error:", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const LogoutUser = (_req, res) => {
  res.clearCookie("accessToken", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return res.status(200).json({ message: "Logged out successfully" });
};

export const GetCurrentUser = async (req, res) => {
  try {
    const query = `
      SELECT
        u.id,
        u.name,
        u.email,
        u.role,
        u.project_id,
        p.name AS project_name,
        p.api_key
      FROM users u
      JOIN projects p ON u.project_id = p.id
      WHERE u.id = ?
    `;
    const [rows] = await pool.execute(query, [req.user.id]);
    const user = rows[0];

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({
      user: normalizeUser({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        projectId: user.project_id,
        projectName: user.project_name,
        apiKey: user.api_key,
      }),
    });
  } catch (err) {
    console.error("GetCurrentUser error:", err);
    return res.status(500).json({ message: "Internal server error" });
  }
};
