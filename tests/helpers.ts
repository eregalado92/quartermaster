/// <reference types="node" />
import request from "supertest";
import { createApp } from "../src/app.js";

export const api = request(createApp());

export async function login(email: string, password: string): Promise<string> {
  const res = await api.post("/auth/login").send({ email, password });
  if (res.status !== 200) throw new Error(`Login failed for ${email}`);
  return res.body.token as string;
}

export const customerToken = () =>
  login("demo@quartermaster.dev", "demo-password");

export const adminToken = () =>
  login("admin@quartermaster.dev", process.env.SEED_ADMIN_PASSWORD ?? "");
