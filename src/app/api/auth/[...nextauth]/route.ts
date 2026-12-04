import NextAuth, { type NextAuthOptions } from "next-auth";
import Github from "next-auth/providers/github";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { prisma } from "@/lib/prisma";
import { compare } from "bcrypt";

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
      async authorize(credentials) {
        if (
          !credentials?.email || !credentials?.password ||
          typeof credentials.email !== "string" || typeof credentials.password !== "string"
        ) {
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


const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };

export const dynamic = "force-dynamic";
