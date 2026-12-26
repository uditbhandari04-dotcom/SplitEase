import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { auth } from "../middleware/auth.js";
import { requireMember } from "../middleware/groupAccess.js";
import { equalSplit, exactSplit, percentSplit } from "../lib/splits.js";

const router = Router({ mergeParams: true }); // so we can read :groupId from the parent route
router.use(auth, requireMember());

const base = {
  description: z.string().trim().min(1).max(100),
  amount: z.number().int().positive().max(100_000_000), // paise, max ₹10 lakh
  paidById: z.number().int().positive(),
};

const expenseSchema = z.discriminatedUnion("splitType", [
  z.object({
    ...base,
    splitType: z.literal("EQUAL"),
    participants: z.array(z.number().int().positive()).min(1),
  }),
  z.object({
    ...base,
    splitType: z.literal("EXACT"),
    splits: z
      .array(z.object({ userId: z.number().int().positive(), amount: z.number().int().min(0) }))
      .min(1),
  }),
  z.object({
    ...base,
    splitType: z.literal("PERCENT"),
    splits: z
      .array(z.object({ userId: z.number().int().positive(), percent: z.number().min(0).max(100) }))
      .min(1),
  }),
]);

router.post("/", async (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ errors: parsed.error.flatten() });

  const data = parsed.data;
  const involved =
    data.splitType === "EQUAL"
      ? data.participants
      : data.splits.map((s) => s.userId);

  if (new Set(involved).size !== involved.length)
    return res.status(400).json({ message: "Duplicate users in split" });

  // payer and everyone in the split must belong to this group
  const ids = [...new Set([data.paidById, ...involved])];
  const memberCount = await prisma.groupMember.count({
    where: { groupId: req.groupId, userId: { in: ids } },
  });
  if (memberCount !== ids.length)
    return res.status(400).json({ message: "All users must be members of the group" });

  let splits;
  try {
    if (data.splitType === "EQUAL") splits = equalSplit(data.amount, data.participants);
    else if (data.splitType === "EXACT") splits = exactSplit(data.amount, data.splits);
    else splits = percentSplit(data.amount, data.splits);
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }

  const expense = await prisma.$transaction(async (tx) =>
    tx.expense.create({
      data: {
        groupId: req.groupId,
        paidById: data.paidById,
        amount: data.amount,
        description: data.description,
        splitType: data.splitType,
        splits: { create: splits },
      },
      include: { splits: true },
    })
  );

  res.status(201).json({ expense });
});

router.get("/", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

  const [expenses, total] = await Promise.all([
    prisma.expense.findMany({
      where: { groupId: req.groupId },
      include: {
        paidBy: { select: { id: true, name: true } },
        splits: { include: { user: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.expense.count({ where: { groupId: req.groupId } }),
  ]);

  res.json({ expenses, page, limit, total });
});

router.delete("/:expenseId", async (req, res) => {
  const expenseId = Number(req.params.expenseId);
  if (!Number.isInteger(expenseId))
    return res.status(400).json({ message: "Invalid expense id" });

  const expense = await prisma.expense.findFirst({
    where: { id: expenseId, groupId: req.groupId },
  });
  if (!expense) return res.status(404).json({ message: "Expense not found" });

  // only the payer or a group admin can delete
  if (expense.paidById !== req.user.id && req.membership.role !== "ADMIN")
    return res.status(403).json({ message: "Not allowed" });

  await prisma.expense.delete({ where: { id: expenseId } }); // splits cascade
  res.json({ message: "Expense deleted" });
});

export default router;