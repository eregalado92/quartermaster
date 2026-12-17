import { beforeAll, describe, expect, it } from "vitest";
import { adminToken, api, customerToken } from "./helpers.js";

let admin: string;

beforeAll(async () => {
  admin = await adminToken();
});

async function firstOrder(status: string) {
  const res = await api
    .get(`/admin/orders?status=${status}`)
    .auth(admin, { type: "bearer" });
  return res.body.items[0] as { id: string };
}

async function stockOf(slug: string): Promise<number> {
  return (await api.get(`/products/${slug}`)).body.product.stock as number;
}

describe("admin", () => {
  it("is closed to customers", async () => {
    const customer = await customerToken();
    const res = await api
      .get("/admin/reports/sales")
      .auth(customer, { type: "bearer" });
    expect(res.status).toBe(403);
  });

  it("blocks an order from skipping steps", async () => {
    const placed = await firstOrder("PLACED");
    const res = await api
      .patch(`/admin/orders/${placed.id}/status`)
      .auth(admin, { type: "bearer" })
      .send({ status: "DELIVERED" });
    expect(res.status).toBe(409);
  });

  it("puts stock back when an order is cancelled", async () => {
    const placed = await firstOrder("PLACED");
    const detail = await api
      .get(`/orders/${placed.id}`)
      .auth(admin, { type: "bearer" });
    const line = detail.body.order.items[0];
    const before = await stockOf(line.product.slug);

    const res = await api
      .patch(`/admin/orders/${placed.id}/status`)
      .auth(admin, { type: "bearer" })
      .send({ status: "CANCELLED" });
    expect(res.status).toBe(200);
    expect(await stockOf(line.product.slug)).toBe(before + line.quantity);
  });

  it("reports sales, best sellers, categories and inventory", async () => {
    const get = (path: string) =>
      api.get(`/admin/reports/${path}`).auth(admin, { type: "bearer" });

    const sales = await get("sales");
    expect(sales.status).toBe(200);
    expect(sales.body.revenueCents).toBeGreaterThan(0);

    const top = await get("top-products");
    expect(top.body.items.length).toBeGreaterThan(0);

    const categories = await get("category-sales");
    expect(categories.body.items).toHaveLength(6);

    const inventory = await get("inventory");
    expect(inventory.body.items[0].status).toBe("out_of_stock");
  });
});
