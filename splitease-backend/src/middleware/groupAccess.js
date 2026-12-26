import { prisma } from "../lib/prisma.js";

// usage: router.get("/:groupId", auth, requireMember(), handler)
//        router.post("/:groupId/members", auth, requireMember("ADMIN"), handler)
export const requireMember = (requiredRole) => async (req, res, next) => {
  const groupId = Number(req.params.groupId);
  if (!Number.isInteger(groupId))
    return res.status(400).json({ message: "Invalid group id" });

  const membership = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: req.user.id, groupId } },
  });

  // 404 (not 403) so outsiders can't tell which group ids exist
  if (!membership) return res.status(404).json({ message: "Group not found" });

  if (requiredRole && membership.role !== requiredRole)
    return res.status(403).json({ message: "Admin access required" });

  req.groupId = groupId;
  req.membership = membership;
  next();
};