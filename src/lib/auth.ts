import type { NextAuthOptions } from "next-auth";
import Github from "next-auth/providers/github";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { compare } from "bcrypt";
import { rateLimit } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_PER_EMAIL = 10; // brute force against one account
const LOGIN_MAX_PER_IP = 30;    // credential stuffing from one client

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: "jwt" as const,
  },
  providers: [
    Github({
      clientId: process.env.GITHUB_ID!,
      clientSecret: process.env.GITHUB_SECRET!,
    }),
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, req) {
        if (
          !credentials?.email || !credentials?.password ||
          typeof credentials.email !== "string" || typeof credentials.password !== "string"
        ) {
          return null;
        }

        // Brute-force protection: limit attempts per account and per client IP
        const ip = getClientIp(req?.headers);
        const byEmail = rateLimit(`login:email:${credentials.email.trim().toLowerCase()}`, LOGIN_MAX_PER_EMAIL, LOGIN_WINDOW_MS);
        const byIp = rateLimit(`login:ip:${ip}`, LOGIN_MAX_PER_IP, LOGIN_WINDOW_MS);
        if (!byEmail.ok || !byIp.ok) {
          return null;
        }

        // Fetch user from database
        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        });


        // Same response for "no user" / "no password" / "wrong password"
        // so the login form can't be used to discover registered emails.
        if (!user || !user.passwordHash) {
          return null;
        }


        const isPasswordValid = await compare(
          credentials.password,
          user.passwordHash
        );

        return isPasswordValid ? user : null;
        },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
      }
      // Profile edits call useSession().update({ name }) so the sidebar shows the new name
      if (trigger === "update" && session && typeof session.name !== "undefined") {
        token.name = typeof session.name === "string" ? session.name.slice(0, 100) : null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
};
