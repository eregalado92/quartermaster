import { jwtVerify, SignJWT } from "jose";
import type { Role } from "../generated/prisma/client.js";

const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) {
  throw new Error(
    "JWT_SECRET must be set in .env and be at least 32 characters.",
  );
}
const key = new TextEncoder().encode(secret);

export type TokenUser = { id: string; role: Role };

export async function signToken(user: TokenUser): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer("quartermaster")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
}

export async function verifyToken(token: string): Promise<TokenUser> {
  const { payload } = await jwtVerify(token, key, {
    issuer: "quartermaster",
    algorithms: ["HS256"],
  });
  if (
    !payload.sub ||
    (payload.role !== "CUSTOMER" && payload.role !== "ADMIN")
  ) {
    throw new Error("Token is missing its user or role.");
  }
  return { id: payload.sub, role: payload.role };
}
