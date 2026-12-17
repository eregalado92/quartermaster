import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";
import { currentUser, requireAuth } from "../middleware/auth.js";

export const reviewsRouter = Router();

export const reviewBody = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(3).max(1000),
});

reviewsRouter.post("/products/:slug/reviews", requireAuth, async (req, res) => {
  const body = reviewBody.parse(req.body);
  const { slug } = req.params;
  const userId = currentUser(res).id;

  const product = await prisma.product.findUnique({ where: { slug } });
  if (!product) throw new HttpError(404, "Product not found");

  const bought = await prisma.orderItem.findFirst({
    where: {
      productId: product.id,
      order: { userId, status: { not: "CANCELLED" } },
    },
  });
  if (!bought) {
    throw new HttpError(403, "You can only review products you have ordered");
  }

  const existing = await prisma.review.findUnique({
    where: { productId_userId: { productId: product.id, userId } },
  });
  if (existing) throw new HttpError(409, "You already reviewed this product");

  const review = await prisma.review.create({
    data: { ...body, productId: product.id, userId },
    select: { id: true, rating: true, comment: true, createdAt: true },
  });
  res.status(201).json({ review });
});
