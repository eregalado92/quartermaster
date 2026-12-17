import { Router } from "express";
import { z } from "zod";
import type { OrderStatus } from "../generated/prisma/client.js";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("ADMIN"));

export const statuses = [
  "PLACED",
  "PACKED",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
] as const;

const nextStatuses: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ["PACKED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

const LOW_STOCK = 10;

adminRouter.get("/orders", async (req, res) => {
  const { status } = z
    .object({ status: z.enum(statuses).optional() })
    .parse(req.query);
  const orders = await prisma.order.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { name: true, email: true } },
      _count: { select: { items: true } },
    },
  });
  res.json({ items: orders });
});

adminRouter.patch("/orders/:id/status", async (req, res) => {
  const { id } = z.object({ id: z.uuid() }).parse(req.params);
  const { status } = z.object({ status: z.enum(statuses) }).parse(req.body);

  const order = await prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!current) throw new HttpError(404, "Order not found");
    if (!nextStatuses[current.status].includes(status)) {
      throw new HttpError(
        409,
        `Cannot move an order from ${current.status} to ${status}`,
      );
    }
    // A cancelled order puts its items back on the shelf.
    if (status === "CANCELLED") {
      for (const item of current.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }
    }
    return tx.order.update({ where: { id }, data: { status } });
  });

  res.json({ order });
});

adminRouter.get("/reports/sales", async (_req, res) => {
  const sales = await prisma.order.aggregate({
    where: { status: { not: "CANCELLED" } },
    _count: true,
    _sum: { totalCents: true },
    _avg: { totalCents: true },
    _max: { totalCents: true },
  });
  const byStatus = await prisma.order.groupBy({
    by: ["status"],
    _count: true,
    orderBy: { status: "asc" },
  });
  res.json({
    orders: sales._count,
    revenueCents: sales._sum.totalCents ?? 0,
    averageOrderCents: Math.round(sales._avg.totalCents ?? 0),
    largestOrderCents: sales._max.totalCents ?? 0,
    byStatus: byStatus.map((s) => ({ status: s.status, orders: s._count })),
  });
});

adminRouter.get("/reports/top-products", async (_req, res) => {
  const rows = await prisma.$queryRaw<
    {
      id: string;
      name: string;
      sku: string;
      sold: number;
      revenueCents: number;
    }[]
  >`
    SELECT p.id, p.name, p.sku,
      SUM(oi.quantity)::int AS "sold",
      SUM(oi.quantity * oi."unitPriceCents")::int AS "revenueCents"
    FROM "OrderItem" oi
    JOIN "Order" o ON o.id = oi."orderId"
    JOIN "Product" p ON p.id = oi."productId"
    WHERE o.status <> 'CANCELLED'
    GROUP BY p.id
    ORDER BY "sold" DESC, "revenueCents" DESC
    LIMIT 10`;
  res.json({ items: rows });
});

adminRouter.get("/reports/category-sales", async (_req, res) => {
  const rows = await prisma.$queryRaw<
    { id: string; name: string; itemsSold: number; revenueCents: number }[]
  >`
    SELECT c.id, c.name,
      COALESCE(SUM(oi.quantity), 0)::int AS "itemsSold",
      COALESCE(SUM(oi.quantity * oi."unitPriceCents"), 0)::int AS "revenueCents"
    FROM "Category" c
    LEFT JOIN "Product" p ON p."categoryId" = c.id
    LEFT JOIN (
      "OrderItem" oi
      JOIN "Order" o ON o.id = oi."orderId" AND o.status <> 'CANCELLED'
    ) ON oi."productId" = p.id
    GROUP BY c.id
    ORDER BY "revenueCents" DESC`;
  res.json({ items: rows });
});

adminRouter.get("/reports/inventory", async (_req, res) => {
  const products = await prisma.product.findMany({
    orderBy: [{ stock: "asc" }, { name: "asc" }],
    select: {
      id: true,
      sku: true,
      name: true,
      stock: true,
      category: { select: { name: true } },
    },
  });
  const items = products.map((p) => ({
    ...p,
    status:
      p.stock === 0
        ? "out_of_stock"
        : p.stock <= LOW_STOCK
          ? "low_stock"
          : "in_stock",
  }));
  res.json({
    lowStockThreshold: LOW_STOCK,
    outOfStock: items.filter((i) => i.status === "out_of_stock").length,
    lowStock: items.filter((i) => i.status === "low_stock").length,
    items,
  });
});
