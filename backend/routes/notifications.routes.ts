import { Router } from "express";
import { prisma } from "../config/database";
import { asyncRoute, authenticate, type AuthRequest } from "../middleware/auth";

const router = Router();
router.use(authenticate);
router.get("/", asyncRoute(async (req, res) => {
  const notifications = await prisma.careNotification.findMany({
    where: { userId: (req as AuthRequest).user!.sub }, orderBy: { createdAt: "desc" }, take: 100,
  });
  return res.json({ notifications });
}));
router.patch("/:id/read", asyncRoute(async (req, res) => {
  const result = await prisma.careNotification.updateMany({
    where: { id: String(req.params.id), userId: (req as AuthRequest).user!.sub, readAt: null },
    data: { readAt: new Date() },
  });
  return res.json({ updated: result.count > 0 });
}));
export default router;
