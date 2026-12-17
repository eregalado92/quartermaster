import { hash, verify } from "@node-rs/argon2";
import { Router } from "express";
import { z } from "zod";
import { signToken } from "../auth/tokens.js";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";
import { currentUser, requireAuth } from "../middleware/auth.js";

export const authRouter = Router();

export const registerBody = z.object({
  email: z
    .email()
    .max(254)
    .transform((e) => e.toLowerCase()),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(12).max(128),
});

export const loginBody = z.object({
  email: z.email().transform((e) => e.toLowerCase()),
  password: z.string().min(1).max(128),
});

const publicUser = {
  id: true,
  email: true,
  name: true,
  role: true,
  createdAt: true,
} as const;

const dummyHash = await hash("timing-safe-dummy-password");

authRouter.post("/register", async (req, res) => {
  const body = registerBody.parse(req.body);
  const taken = await prisma.user.findUnique({ where: { email: body.email } });
  if (taken) throw new HttpError(409, "That email is already registered");

  const user = await prisma.user.create({
    data: {
      email: body.email,
      name: body.name,
      passwordHash: await hash(body.password),
    },
    select: publicUser,
  });
  res.status(201).json({ user, token: await signToken(user) });
});

authRouter.post("/login", async (req, res) => {
  const body = loginBody.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  const ok = await verify(user?.passwordHash ?? dummyHash, body.password);
  if (!user || !ok) throw new HttpError(401, "Wrong email or password");

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
    },
    token: await signToken(user),
  });
});

authRouter.get("/me", requireAuth, async (_req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: currentUser(res).id },
    select: publicUser,
  });
  if (!user) throw new HttpError(404, "User not found");
  res.json({ user });
});
