import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { HttpError } from "../utils/http-error.js";

const tokenSecret = process.env.JWT_SECRET;

function makeToken(userId: string) {
  if (!tokenSecret) throw new Error("JWT_SECRET is missing");
  return jwt.sign({ userId }, tokenSecret, { expiresIn: "7d" });
}

function publicUser(user: { _id: unknown; name: string; email: string }) {
  return { id: String(user._id), name: user.name, email: user.email };
}

export async function registerUser(name: string, email: string, password: string) {
  const existingUser = await User.findOne({ email });
  if (existingUser) throw new HttpError(409, "Email is already registered");

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ name, email, password: passwordHash });
  return { user: publicUser(user), token: makeToken(String(user._id)) };
}

export async function loginUser(email: string, password: string) {
  const user = await User.findOne({ email }).select("+password");
  if (!user || !user.isActive || !(await bcrypt.compare(password, user.password))) {
    throw new HttpError(401, "Email or password is incorrect");
  }

  return { user: publicUser(user), token: makeToken(String(user._id)) };
}

export async function getCurrentUser(userId: string) {
  const user = await User.findById(userId);
  if (!user || !user.isActive) throw new HttpError(401, "User account is unavailable");
  return publicUser(user);
}
