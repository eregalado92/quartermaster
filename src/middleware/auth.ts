import type { NextFunction, Request, Response } from "express";
import type { Role } from "../generated/prisma/client.js";
import { verifyToken, type TokenUser } from "../auth/tokens.js";
import { HttpError } from "../errors.js";

export function currentUser(res: Response): TokenUser {
  return res.locals.user as TokenUser;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    throw new HttpError(401, "Sign in first");
  }
  try {
    res.locals.user = await verifyToken(token);
  } catch {
    throw new HttpError(401, "Invalid or expired token");
  }
  next();
}

export function requireRole(...roles: Role[]) {
  return (_req: Request, res: Response, next: NextFunction) => {
    if (!roles.includes(currentUser(res).role)) {
      throw new HttpError(403, "You do not have access to this");
    }
    next();
  };
}
