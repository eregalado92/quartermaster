import { describe, expect, it } from "vitest";
import { api, customerToken } from "./helpers.js";

describe("health", () => {
  it("reports the API and database as up", async () => {
    const res = await api.get("/health");
    expect(res.status).toBe(200);
    expect(res.body.checks.database).toBe("up");
  });

  it("answers unknown routes with a JSON 404", async () => {
    const res = await api.get("/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Not found" });
  });
});

describe("auth", () => {
  const newUser = {
    email: "New.Recruit@Example.com",
    name: "New Recruit",
    password: "a-long-enough-password",
  };

  it("registers a customer and never returns the password hash", async () => {
    const res = await api.post("/auth/register").send(newUser);
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe("new.recruit@example.com");
    expect(res.body.user.role).toBe("CUSTOMER");
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.token).toEqual(expect.any(String));
  });

  it("refuses a second account with the same email", async () => {
    const res = await api.post("/auth/register").send(newUser);
    expect(res.status).toBe(409);
  });

  it("ignores a role sent at sign-up", async () => {
    const res = await api
      .post("/auth/register")
      .send({ ...newUser, email: "sneaky@example.com", role: "ADMIN" });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe("CUSTOMER");
  });

  it("explains every invalid field", async () => {
    const res = await api
      .post("/auth/register")
      .send({ email: "nope", name: "", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.details.map((d: { field: string }) => d.field)).toEqual([
      "email",
      "name",
      "password",
    ]);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrongPassword = await api
      .post("/auth/login")
      .send({ email: "demo@quartermaster.dev", password: "guess" });
    const unknownEmail = await api
      .post("/auth/login")
      .send({ email: "ghost@example.com", password: "guess" });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it("returns the signed-in user from /auth/me", async () => {
    const token = await customerToken();
    const res = await api.get("/auth/me").auth(token, { type: "bearer" });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe("demo@quartermaster.dev");
  });

  it("rejects missing and forged tokens", async () => {
    expect((await api.get("/auth/me")).status).toBe(401);
    const forged = await api
      .get("/auth/me")
      .auth("abc.def.ghi", { type: "bearer" });
    expect(forged.status).toBe(401);
  });
});
