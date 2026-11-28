/**
 * PrePilot 2.0 Application Server (Express)
 */
import express from "express";
import cors from "cors";
import "dotenv/config";
import apiRoutes from "./routes/api.js";

const app = express();
const PORT = process.env.PORT || 5001;

const allowedOrigins = new Set(
  (process.env.FRONTEND_ORIGINS || "http://127.0.0.1:5173,http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
);

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin) ? origin || false : false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

// Body parsers
app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));

// Request logger
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - start;
    console.log(`[Backend API] ${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`);
  });
  next();
});

// API Routes
app.use("/api", apiRoutes);

// Root route
app.get("/", (req, res) => {
  res.json({
    product: "PrePilot 2.0",
    description: "Evidence-Based Career Readiness Intelligence System",
    status: "online",
    api_docs: "/api/health"
  });
});

// 404 Handler
app.use((req, res) => {
  res.status(404).json({ success: false, error: "Endpoint not found." });
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error("Unhandled Server Error:", err);
  res.status(500).json({
    success: false,
    error: err.message || "An unexpected internal server error occurred."
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("============================================================");
  console.log(`PrePilot 2.0 Application Backend running on: http://127.0.0.1:${PORT}`);
  console.log(`API Base: http://127.0.0.1:${PORT}/api`);
  console.log("Compliant with PrePilot SRS v2.0 (GLA University)");
  console.log("============================================================");
});
