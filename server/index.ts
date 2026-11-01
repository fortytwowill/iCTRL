import express from "express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./src/auth/index.js";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json());

import inventoryRouter from "./src/routes/inventory.js";
import projectsRouter from "./src/routes/projects.js";
import vendorsRouter from "./src/routes/vendors.js";
import locationsRouter from "./src/routes/locations.js";
 import categoriesRouter from "./src/routes/categories.js";
 import locationsRouter from "./src/routes/locations.js";
 import usersRouter from "./src/routes/users.js";
import serialBatchRouter from "./src/routes/serial-batch.js";
import scheduledReportsRouter from "./src/routes/scheduled-reports.js";
import bugReportsRouter from "./src/routes/bug-reports.js";
import settingsRouter from "./src/routes/settings.js";
const port = Number(process.env.PORT) || 3000;

// better-auth handles /api/auth/* routes
app.use("/api/auth", toNodeHandler(auth));

// Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});
app.use("/api/inventory", inventoryRouter);
app.use("/api/projects", projectsRouter);
app.use("/api/vendors", vendorsRouter);
app.use("/api/locations", locationsRouter);
app.use("/api/purchase-orders", purchaseOrdersRouter);
app.use("/api/serial-batch", serialBatchRouter);
app.use("/api/scheduled-reports", scheduledReportsRouter);
 app.use("/api/categories", categoriesRouter);
 app.use("/api/locations", locationsRouter);
 app.use("/api/users", usersRouter);
app.use("/api/settings", settingsRouter);

// Serve Vite SPA build in production
const distPath = path.resolve(__dirname, "../dist");
const hasDist = fs.existsSync(distPath);
if (hasDist) {
  app.use(express.static(distPath));
}

// SPA fallback — any non-API route serves index.html
app.use((req, res, next) => {
  if (req.path.startsWith("/api/") || !hasDist) {
    return next();
  }
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(port, () => {
  console.log(`[iCTRL] Server running on http://localhost:${port}`);
  console.log(`[iCTRL] Auth endpoints at http://localhost:${port}/api/auth`);
});