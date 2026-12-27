import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { z } from "zod";
import { clientOrigin } from "./config/env";
import authRoutes from "./routes/auth.routes";
import adminRoutes from "./routes/admin.routes";
import doctorRoutes from "./routes/doctor.routes";
import healthcareRoutes from "./routes/healthcare.routes";
import notificationRoutes from "./routes/notifications.routes";
import residentRoutes from "./routes/resident.routes";
import nursingRoutes from "./routes/nursing.routes";
import { familyCareObservations } from "./routes/care-observations.routes";

const app = express();

app.use(cors({ origin: [clientOrigin, "http://localhost:8081", "http://127.0.0.1:8081"] }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "smart-care-home-api" }));
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/doctor", doctorRoutes);
app.use("/api/healthcare", healthcareRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/resident", residentRoutes);
app.use("/api/nursing", nursingRoutes);
app.use("/api/family", familyCareObservations);

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error);
  if (error instanceof z.ZodError) return res.status(400).json({ error: error.issues[0]?.message ?? "Invalid request." });
  return res.status(500).json({ error: "Something went wrong. Please try again." });
});

export default app;
