import { z } from "zod";
import { statuses } from "../routes/admin.js";
import { loginBody, registerBody } from "../routes/auth.js";
import { listQuery, productBody } from "../routes/catalog.js";
import { orderBody } from "../routes/orders.js";
import { reviewBody } from "../routes/reviews.js";

type Schema = z.ZodType;

const json = (schema: Schema) => z.toJSONSchema(schema, { io: "input" });

const body = (schema: Schema, example?: object) => ({
  required: true,
  content: { "application/json": { schema: json(schema), example } },
});

const ok = (description: string) => ({ description });

const pathParam = (name: string, description: string) => ({
  name,
  in: "path",
  required: true,
  description,
  schema: { type: "string" },
});

const errors = {
  400: ok("Invalid input. The response lists each bad field."),
  401: ok("Missing, invalid or expired token"),
  403: ok("Signed in, but not allowed"),
  404: ok("Not found"),
  409: ok("Conflict, such as not enough stock or a duplicate"),
  429: ok("Too many requests. Wait and try again."),
};

const pick = (...codes: (keyof typeof errors)[]) =>
  Object.fromEntries(codes.map((c) => [c, errors[c]]));

const bearer = [{ bearerAuth: [] }];

const listParams = Object.entries(json(listQuery).properties ?? {}).map(
  ([name, schema]) => ({ name, in: "query", required: false, schema }),
);

export function buildOpenApi() {
  return {
    openapi: "3.1.0",
    info: {
      title: "Quartermaster API",
      version: "1.0.0",
      description:
        "Inventory-aware store API for outdoor and field gear. Try it: sign in with **demo@quartermaster.dev** / **demo-password** at POST /auth/login, then paste the token under Authentication.",
    },
    tags: [
      { name: "Auth" },
      { name: "Catalog" },
      { name: "Orders" },
      { name: "Reviews" },
      { name: "Admin", description: "Needs an ADMIN token." },
      { name: "System" },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
    },
    paths: {
      "/health": {
        get: {
          tags: ["System"],
          summary: "API and database status",
          responses: { 200: ok("Up"), 503: ok("Database down") },
        },
      },
      "/auth/register": {
        post: {
          tags: ["Auth"],
          summary: "Create a customer account",
          requestBody: body(registerBody),
          responses: { 201: ok("Account and token"), ...pick(400, 409, 429) },
        },
      },
      "/auth/login": {
        post: {
          tags: ["Auth"],
          summary: "Sign in and get a token (1 hour)",
          requestBody: body(loginBody, {
            email: "demo@quartermaster.dev",
            password: "demo-password",
          }),
          responses: { 200: ok("Token and user"), ...pick(400, 401, 429) },
        },
      },
      "/auth/me": {
        get: {
          tags: ["Auth"],
          summary: "The signed-in user",
          security: bearer,
          responses: { 200: ok("User"), ...pick(401) },
        },
      },
      "/categories": {
        get: {
          tags: ["Catalog"],
          summary: "Categories with product counts",
          responses: { 200: ok("Categories") },
        },
      },
      "/products": {
        get: {
          tags: ["Catalog"],
          summary: "Search, filter, sort and page products",
          parameters: listParams,
          responses: { 200: ok("A page of products"), ...pick(400) },
        },
        post: {
          tags: ["Admin"],
          summary: "Add a product",
          security: bearer,
          requestBody: body(productBody),
          responses: { 201: ok("Created"), ...pick(400, 401, 403, 409) },
        },
      },
      "/products/{slug}": {
        get: {
          tags: ["Catalog"],
          summary: "One product with reviews and average rating",
          parameters: [pathParam("slug", "For example: ridgeline-45l-pack")],
          responses: { 200: ok("Product"), ...pick(404) },
        },
      },
      "/products/{id}": {
        patch: {
          tags: ["Admin"],
          summary: "Change a product (any fields but SKU)",
          security: bearer,
          parameters: [pathParam("id", "Product id")],
          requestBody: body(productBody.omit({ sku: true }).partial()),
          responses: { 200: ok("Updated"), ...pick(400, 401, 403, 404) },
        },
        delete: {
          tags: ["Admin"],
          summary: "Delete a product that was never ordered",
          security: bearer,
          parameters: [pathParam("id", "Product id")],
          responses: { 204: ok("Deleted"), ...pick(401, 403, 404, 409) },
        },
      },
      "/products/{slug}/reviews": {
        post: {
          tags: ["Reviews"],
          summary: "Review a product you bought (once)",
          security: bearer,
          parameters: [pathParam("slug", "Product slug")],
          requestBody: body(reviewBody),
          responses: {
            201: ok("Review"),
            ...pick(400, 401, 403, 404, 409),
          },
        },
      },
      "/orders": {
        post: {
          tags: ["Orders"],
          summary: "Place an order (stock is checked and reserved)",
          security: bearer,
          requestBody: body(orderBody),
          responses: { 201: ok("Order"), ...pick(400, 401, 404, 409, 429) },
        },
        get: {
          tags: ["Orders"],
          summary: "Your orders",
          security: bearer,
          responses: { 200: ok("Orders"), ...pick(401) },
        },
      },
      "/orders/{id}": {
        get: {
          tags: ["Orders"],
          summary: "One of your orders (admins can read any)",
          security: bearer,
          parameters: [pathParam("id", "Order id")],
          responses: { 200: ok("Order"), ...pick(401, 404) },
        },
      },
      "/admin/orders": {
        get: {
          tags: ["Admin"],
          summary: "All orders, optionally by status",
          security: bearer,
          parameters: [
            {
              name: "status",
              in: "query",
              required: false,
              schema: { type: "string", enum: [...statuses] },
            },
          ],
          responses: { 200: ok("Orders"), ...pick(401, 403) },
        },
      },
      "/admin/orders/{id}/status": {
        patch: {
          tags: ["Admin"],
          summary: "Move an order along (cancel puts stock back)",
          security: bearer,
          parameters: [pathParam("id", "Order id")],
          requestBody: body(z.object({ status: z.enum(statuses) })),
          responses: {
            200: ok("Updated order"),
            ...pick(400, 401, 403, 404, 409),
          },
        },
      },
      ...Object.fromEntries(
        [
          ["sales", "Revenue and order counts by status"],
          ["top-products", "Best sellers by units"],
          ["category-sales", "Revenue by category"],
          ["inventory", "Stock levels and low-stock list"],
        ].map(([name, summary]) => [
          `/admin/reports/${name}`,
          {
            get: {
              tags: ["Admin"],
              summary,
              security: bearer,
              responses: { 200: ok("Report"), ...pick(401, 403) },
            },
          },
        ]),
      ),
    },
  };
}
