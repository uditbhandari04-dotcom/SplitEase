import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { auth } from "../middleware/auth.js";
import { requireMember } from "../middleware/groupAccess.js";

const router = Router();
router.use(auth); // every group route needs a logged-in user

const createSchema = z.object({ name: z.string().trim().min(2).max(50) });
const addMemberSchema = z.object({ email: z.string().email() });

const userSelect = { id: true, name: true, email: true };

// create a group; the creator becomes ADMIN
router.post("/", async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ errors: parsed.error.flatten().fieldErrors });

  const group = await prisma.group.create({
    data: {
      name: parsed.data.name,
      members: { create: { userId: req.user.id, role: "ADMIN" } },
    },
  });
  res.status(201).json({ group });
});

// list my groups
router.get("/", async (req, res) => {
  const memberships = await prisma.groupMember.findMany({
    where: { userId: req.user.id },
    include: { group: { include: { _count: { select: { members: true } } } } },
    orderBy: { group: { createdAt: "desc" } },
  });

  const groups = memberships.map((m) => ({
    id: m.group.id,
    name: m.group.name,
    role: m.role,
    memberCount: m.group._count.members,
  }));
  res.json({ groups });
});

// one group with members
router.get("/:groupId", requireMember(), async (req, res) => {
  const group = await prisma.group.findUnique({
    where: { id: req.groupId },
    include: {
      members: { include: { user: { select: userSelect } } },
    },
  });

  res.json({
    group: {
      id: group.id,
      name: group.name,
      myRole: req.membership.role,
      members: group.members.map((m) => ({ ...m.user, role: m.role })),
    },
  });
});

// add a member by email (admin only)
router.post("/:groupId/members", requireMember("ADMIN"), async (req, res) => {
  const parsed = addMemberSchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ errors: parsed.error.flatten().fieldErrors });

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
    select: userSelect,
  });
  if (!user) return res.status(404).json({ message: "No user with that email" });

  const already = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: user.id, groupId: req.groupId } },
  });
  if (already) return res.status(409).json({ message: "Already a member" });

  await prisma.groupMember.create({
    data: { userId: user.id, groupId: req.groupId },
  });
  res.status(201).json({ member: { ...user, role: "MEMBER" } });
});

// remove a member (admin removes anyone, a member can remove themselves)
router.delete("/:groupId/members/:userId", requireMember(), async (req, res) => {
  const targetId = Number(req.params.userId);
  if (!Number.isInteger(targetId))
    return res.status(400).json({ message: "Invalid user id" });

  const isSelf = targetId === req.user.id;
  if (!isSelf && req.membership.role !== "ADMIN")
    return res.status(403).json({ message: "Admin access required" });

  const target = await prisma.groupMember.findUnique({
    where: { userId_groupId: { userId: targetId, groupId: req.groupId } },
  });
  if (!target) return res.status(404).json({ message: "Member not found" });

  // never leave a group without an admin
  if (target.role === "ADMIN") {
    const admins = await prisma.groupMember.count({
      where: { groupId: req.groupId, role: "ADMIN" },
    });
    if (admins <= 1)
      return res.status(400).json({ message: "Group needs at least one admin" });
  }

  await prisma.groupMember.delete({
    where: { userId_groupId: { userId: targetId, groupId: req.groupId } },
  });
  res.json({ message: "Member removed" });
});

export default router;