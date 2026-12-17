/// <reference types="node" />
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { api } from "./helpers.js";

describe("rate limits", () => {
  it("blocks the 11th login attempt in 15 minutes", async () => {
    const limited = request(createApp({ rateLimits: true }));
    const attempt = () =>
      limited
        .post("/auth/login")
        .send({ email: "nobody@example.com", password: "wrong-password" });

    for (let i = 0; i < 10; i++) {
      expect((await attempt()).status).toBe(401);
    }
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toMatch(/too many/i);
    expect(blocked.headers["ratelimit-policy"]).toBeDefined();
  });

  it("is off in tests unless asked for", async () => {
    const res = await api.get("/categories");
    expect(res.headers["ratelimit-policy"]).toBeUndefined();
  });
});

describe("CORS", () => {
  it("allows the storefront origin", async () => {
    const res = await api
      .get("/categories")
      .set("Origin", "http://localhost:5173");
    expect(res.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
  });

  it("does not allow other sites", async () => {
    const res = await api
      .get("/categories")
      .set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("docs", () => {
  it("serves the OpenAPI spec", async () => {
    const res = await api.get("/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe("3.1.0");
    expect(res.body.paths["/orders"].post.requestBody).toBeDefined();
  });

  it("serves the docs page and its script", async () => {
    const page = await api.get("/docs");
    expect(page.status).toBe(200);
    expect(page.text).toContain('src="/docs/scalar.js"');
    const js = await api.get("/docs/scalar.js");
    expect(js.status).toBe(200);
    expect(js.headers["content-type"]).toMatch(/javascript/);
  });
});
