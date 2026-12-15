import { z } from "zod";
import type { Request, Response } from "express";
import { registerUser, loginUser, getCurrentUser } from "../services/auth.service.js";
import { HttpError } from "../utils/http-error.js";

const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().email("Enter a valid email address").transform((value) => value.toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters").max(100)
});

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").transform((value) => value.toLowerCase()),
  password: z.string().min(1, "Password is required")
});

export async function register(req: Request, res: Response) {
  const input = registerSchema.safeParse(req.body);
  if (!input.success) throw new HttpError(400, input.error.issues[0]?.message ?? "Invalid registration details");
  const data = await registerUser(input.data.name, input.data.email, input.data.password);
  res.status(201).json({ success: true, message: "Account created", data });
}

export async function login(req: Request, res: Response) {
  const input = loginSchema.safeParse(req.body);
  if (!input.success) throw new HttpError(400, input.error.issues[0]?.message ?? "Invalid login details");
  const data = await loginUser(input.data.email, input.data.password);
  res.json({ success: true, message: "Signed in", data });
}

export async function currentUser(req: Request, res: Response) {
  if (!req.userId) throw new HttpError(401, "Sign in to continue");
  const user = await getCurrentUser(req.userId);
  res.json({ success: true, data: user });
}

// Bearer tokens are stateless. The client logs out by discarding its token.
export function logout(_req: Request, res: Response) {
  res.json({ success: true, message: "Signed out. Remove the saved token from this device." });
}
