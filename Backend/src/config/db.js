import mysql from "mysql2/promise";
import "./env.js";

const pool = mysql.createPool({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "SentinelX",
    waitForConnections: true,
    connectionLimit: 20,
    queueLimit: 10,
    enableKeepAlive: true
});

const connectDB = async () => {
    try {
        const connection = await pool.getConnection();
        console.log("Database connected successfully");
        connection.release();
    } catch (err) {
        console.error("Error connecting to database:", err.message);
        process.exit(1);
    }
};

export { pool, connectDB };
