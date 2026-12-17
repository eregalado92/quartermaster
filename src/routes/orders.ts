import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";
import { currentUser, requireAuth } from "../middleware/auth.js";

export const ordersRouter = Router();
ordersRouter.use(requireAuth);

export const orderBody = z.object({
  items: z
    .array(
      z.object({
        productId: z.uuid(),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1)
    .max(20),
});

const idParam = z.object({ id: z.uuid() });

const orderDetails = {
  items: {
    select: {
      quantity: true,
      unitPriceCents: true,
      product: { select: { id: true, name: true, sku: true, slug: true } },
    },
  },
} as const;

ordersRouter.post("/", async (req, res) => {
  const body = orderBody.parse(req.body);

  const quantities = new Map<string, number>();
  for (const item of body.items) {
    quantities.set(
      item.productId,
      (quantities.get(item.productId) ?? 0) + item.quantity,
    );
  }

  const order = await prisma.$transaction(async (tx) => {
    const lines = [];
    for (const [productId, quantity] of quantities) {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) throw new HttpError(400, `Unknown product ${productId}`);

      const reserved = await tx.product.updateMany({
        where: { id: productId, stock: { gte: quantity } },
        data: { stock: { decrement: quantity } },
      });
      if (reserved.count === 0) {
        throw new HttpError(
          409,
          `Only ${product.stock} left of ${product.name}`,
        );
      }
      lines.push({ productId, quantity, unitPriceCents: product.priceCents });
    }

    return tx.order.create({
      data: {
        userId: currentUser(res).id,
        totalCents: lines.reduce(
          (sum, l) => sum + l.quantity * l.unitPriceCents,
          0,
        ),
        items: { create: lines },
      },
      include: orderDetails,
    });
  });

  res.status(201).json({ order });
});

ordersRouter.get("/", async (_req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: currentUser(res).id },
    orderBy: { createdAt: "desc" },
    include: orderDetails,
  });
  res.json({ items: orders });
});

ordersRouter.get("/:id", async (req, res) => {
  const { id } = idParam.parse(req.params);
  const user = currentUser(res);
  const order = await prisma.order.findUnique({
    where: { id },
    include: orderDetails,
  });
  if (!order || (order.userId !== user.id && user.role !== "ADMIN")) {
    throw new HttpError(404, "Order not found");
  }
  res.json({ order });
});
