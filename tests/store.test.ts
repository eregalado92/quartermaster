import { beforeAll, describe, expect, it } from "vitest";
import { adminToken, api, customerToken } from "./helpers.js";

type Product = { id: string; slug: string; stock: number; priceCents: number };

async function product(slug: string): Promise<Product> {
  const res = await api.get(`/products/${slug}`);
  return res.body.product as Product;
}

let customer: string;
let admin: string;

beforeAll(async () => {
  customer = await customerToken();
  admin = await adminToken();
});

describe("catalog", () => {
  it("lists categories with product counts", async () => {
    const res = await api.get("/categories");
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(6);
    expect(res.body.items[0].productCount).toBe(3);
  });

  it("filters, sorts and counts products", async () => {
    const res = await api.get("/products?category=lighting&sort=price_asc");
    expect(res.body.total).toBe(3);
    const prices = res.body.items.map((p: Product) => p.priceCents);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it("rejects a page size over 50", async () => {
    expect((await api.get("/products?limit=999")).status).toBe(400);
  });

  it("shows a product with its average rating", async () => {
    const res = await api.get("/products/ridgeline-45l-pack");
    expect(res.status).toBe(200);
    expect(res.body.product.averageRating).toBe(4.5);
  });

  it("lets only admins add products", async () => {
    const categories = await api.get("/categories");
    const lighting = categories.body.items.find(
      (c: { slug: string }) => c.slug === "lighting",
    );
    const glowStick = {
      sku: "LT-004",
      name: "Trail Glow Stick",
      description: "Bright chemical light stick for 12 hours.",
      priceCents: 399,
      stock: 1,
      categoryId: lighting.id,
    };
    const asCustomer = await api
      .post("/products")
      .auth(customer, { type: "bearer" })
      .send(glowStick);
    expect(asCustomer.status).toBe(403);

    const asAdmin = await api
      .post("/products")
      .auth(admin, { type: "bearer" })
      .send(glowStick);
    expect(asAdmin.status).toBe(201);
    expect(asAdmin.body.product.slug).toBe("trail-glow-stick");
  });
});

describe("orders", () => {
  it("places an order, saves the price and lowers stock", async () => {
    const before = await product("tactical-flashlight-900");
    const res = await api
      .post("/orders")
      .auth(customer, { type: "bearer" })
      .send({ items: [{ productId: before.id, quantity: 2 }] });
    expect(res.status).toBe(201);
    expect(res.body.order.totalCents).toBe(before.priceCents * 2);
    expect((await product("tactical-flashlight-900")).stock).toBe(
      before.stock - 2,
    );
  });

  it("refuses to sell more than is in stock", async () => {
    const lamp = await product("tactical-flashlight-900");
    const res = await api
      .post("/orders")
      .auth(customer, { type: "bearer" })
      .send({ items: [{ productId: lamp.id, quantity: lamp.stock + 1 }] });
    expect(res.status).toBe(409);
  });

  it("changes nothing when one line of an order fails", async () => {
    const pack = await product("ridgeline-45l-pack");
    const soldOut = await product("camp-slip-on");
    const res = await api
      .post("/orders")
      .auth(customer, { type: "bearer" })
      .send({
        items: [
          { productId: pack.id, quantity: 1 },
          { productId: soldOut.id, quantity: 1 },
        ],
      });
    expect(res.status).toBe(409);
    expect((await product("ridgeline-45l-pack")).stock).toBe(pack.stock);
  });

  it("never oversells the last item to buyers at the same moment", async () => {
    const stick = await product("trail-glow-stick");
    const buy = () =>
      api
        .post("/orders")
        .auth(customer, { type: "bearer" })
        .send({ items: [{ productId: stick.id, quantity: 1 }] });
    const results = await Promise.all([buy(), buy(), buy()]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409]);
    expect((await product("trail-glow-stick")).stock).toBe(0);
  });

  it("hides other people's orders", async () => {
    const mine = await api.get("/orders").auth(customer, { type: "bearer" });
    const orderId = mine.body.items[0].id;
    const stranger = await api.post("/auth/register").send({
      email: "stranger@example.com",
      name: "Stranger",
      password: "a-long-enough-password",
    });
    const res = await api
      .get(`/orders/${orderId}`)
      .auth(stranger.body.token, { type: "bearer" });
    expect(res.status).toBe(404);
  });
});

describe("reviews", () => {
  it("lets a buyer review once", async () => {
    const first = await api
      .post("/products/water-filter-straw/reviews")
      .auth(customer, { type: "bearer" })
      .send({ rating: 5, comment: "Saved my trip." });
    expect(first.status).toBe(201);
    const again = await api
      .post("/products/water-filter-straw/reviews")
      .auth(customer, { type: "bearer" })
      .send({ rating: 4, comment: "Still good." });
    expect(again.status).toBe(409);
  });

  it("refuses reviews from people who never bought the product", async () => {
    const res = await api
      .post("/products/signal-lantern/reviews")
      .auth(customer, { type: "bearer" })
      .send({ rating: 4, comment: "Looks nice." });
    expect(res.status).toBe(403);
  });
});
