import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const catalogRouter = Router();

export const listQuery = z.object({
  category: z.string().max(60).optional(),
  q: z.string().trim().max(60).optional(),
  inStock: z.enum(["true", "false"]).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc", "name"]).default("name"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const productBody = z.object({
  sku: z
    .string()
    .trim()
    .regex(/^[A-Z]{2}-\d{3}$/, "Use a SKU like PK-004"),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(1000),
  priceCents: z.number().int().min(1).max(10_000_000),
  stock: z.number().int().min(0).max(100_000),
  imageUrl: z.url().nullable().optional(),
  categoryId: z.uuid(),
});

const idParam = z.object({ id: z.uuid() });

const orderBy: Record<
  z.infer<typeof listQuery>["sort"],
  Prisma.ProductOrderByWithRelationInput
> = {
  newest: { createdAt: "desc" },
  price_asc: { priceCents: "asc" },
  price_desc: { priceCents: "desc" },
  name: { name: "asc" },
};

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

catalogRouter.get("/categories", async (_req, res) => {
  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      _count: { select: { products: true } },
    },
  });
  res.json({
    items: categories.map(({ _count, ...c }) => ({
      ...c,
      productCount: _count.products,
    })),
  });
});

catalogRouter.get("/products", async (req, res) => {
  const query = listQuery.parse(req.query);
  const where: Prisma.ProductWhereInput = {
    ...(query.category && { category: { slug: query.category } }),
    ...(query.q && { name: { contains: query.q, mode: "insensitive" } }),
    ...(query.inStock === "true" && { stock: { gt: 0 } }),
  };
  const [items, total] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: orderBy[query.sort],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: { category: { select: { name: true, slug: true } } },
    }),
    prisma.product.count({ where }),
  ]);
  res.json({ items, page: query.page, limit: query.limit, total });
});

catalogRouter.get("/products/:slug", async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { slug: req.params.slug },
    include: {
      category: { select: { name: true, slug: true } },
      reviews: {
        orderBy: { createdAt: "desc" },
        select: {
          rating: true,
          comment: true,
          createdAt: true,
          user: { select: { name: true } },
        },
      },
    },
  });
  if (!product) throw new HttpError(404, "Product not found");

  const ratings = product.reviews.map((r) => r.rating);
  const averageRating = ratings.length
    ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) /
      10
    : null;
  res.json({ product: { ...product, averageRating } });
});

catalogRouter.post(
  "/products",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    const body = productBody.parse(req.body);
    const clash = await prisma.product.findFirst({
      where: { OR: [{ sku: body.sku }, { slug: slugify(body.name) }] },
    });
    if (clash)
      throw new HttpError(409, "A product with that SKU or name exists");

    const category = await prisma.category.findUnique({
      where: { id: body.categoryId },
    });
    if (!category) throw new HttpError(400, "Unknown category");

    const product = await prisma.product.create({
      data: { ...body, slug: slugify(body.name) },
    });
    res.status(201).json({ product });
  },
);

catalogRouter.patch(
  "/products/:id",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    const { id } = idParam.parse(req.params);
    const body = productBody.omit({ sku: true }).partial().parse(req.body);
    if (Object.keys(body).length === 0) {
      throw new HttpError(400, "Send at least one field to change");
    }
    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, "Product not found");

    const product = await prisma.product.update({
      where: { id },
      data: { ...body, ...(body.name && { slug: slugify(body.name) }) },
    });
    res.json({ product });
  },
);

catalogRouter.delete(
  "/products/:id",
  requireAuth,
  requireRole("ADMIN"),
  async (req, res) => {
    const { id } = idParam.parse(req.params);
    const product = await prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { orderItems: true } } },
    });
    if (!product) throw new HttpError(404, "Product not found");
    if (product._count.orderItems > 0) {
      throw new HttpError(
        409,
        "Product has orders. Set its stock to 0 instead",
      );
    }
    await prisma.product.delete({ where: { id } });
    res.status(204).end();
  },
);
