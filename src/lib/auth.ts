import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";

import clientPromise from "@/lib/db";
import { verifyPassword } from "@/lib/passwords";

type CredentialUser = {
  _id?: string;
  email: string;
  name?: string;
  image?: string;
  passwordHash?: string;
};

function getAuthSecret(): string | undefined {
  if (process.env.NEXTAUTH_SECRET?.trim()) {
    return process.env.NEXTAUTH_SECRET.trim();
  }
  if (process.env.VERCEL === "1") {
    return undefined;
  }
  const secretFile = path.join(process.cwd(), "data", ".local_auth_secret");
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, "utf-8").trim();
      if (existing.length >= 16) return existing;
    }
    const dir = path.dirname(secretFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const created = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, created, "utf-8");
    return created;
  } catch {
    return crypto.createHash("sha256").update(process.cwd()).digest("hex");
  }
}

const providers: NextAuthOptions["providers"] = [
  CredentialsProvider({
    name: "Credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const email = credentials?.email?.trim().toLowerCase();
      const password = credentials?.password;
      if (!email || !password) return null;

      const client = await clientPromise;
      const user = await client.db().collection<CredentialUser>("users").findOne({ email });
      if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
        return null;
      }

      return {
        id: String(user._id),
        email: user.email,
        name: user.name ?? null,
        image: user.image ?? null,
      };
    },
  }),
];

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.unshift(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  );
}

export const authOptions: NextAuthOptions = {
  secret: getAuthSecret(),
  providers,
  session: { strategy: "jwt" },
  pages: { signIn: "/auth" },
  callbacks: {
    async jwt({ token, user, account }) {
      if (user) {
        if (account?.provider && account.provider !== "credentials" && user.email) {
          const email = user.email.trim().toLowerCase();
          try {
            const client = await clientPromise;
            const users = client.db().collection<CredentialUser & { oauthProvider?: string; createdAt?: Date; preferences?: Record<string, unknown> }>("users");
            const existing = await users.findOne({ email });
            if (existing?._id) {
              token.sub = String(existing._id);
            } else {
              const { insertedId } = await users.insertOne({
                email,
                name: user.name ?? email.split("@")[0],
                image: user.image ?? undefined,
                oauthProvider: account.provider,
                createdAt: new Date(),
                preferences: { theme: "light", fontScale: 1, reducedMotion: false, soundOn: true, dailyGoalMinutes: 90 },
              });
              token.sub = String(insertedId);
            }
          } catch {
            token.sub = user.id;
          }
        } else {
          token.sub = user.id;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
  },
};
