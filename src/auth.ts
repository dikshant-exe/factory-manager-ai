import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { loginSchema } from "@/features/auth/schemas";
import {
  findPasswordCredentialByEmail,
  findPrimaryOrganizationId,
} from "@/lib/db/prisma";
import {
  verifyPassword,
  verifyUnknownAccount,
} from "@/lib/auth/password";
import { clearLoginAttempts, consumeAuthAttempt } from "@/lib/auth/rate-limit";

export const { handlers, auth, signIn, signOut } = NextAuth({
  pages: { signIn: "/login" },
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 8,
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;

        if (!consumeAuthAttempt("login", parsed.data.email, request.headers).allowed) return null;

        const account = await findPasswordCredentialByEmail(parsed.data.email);
        if (!account) {
          await verifyUnknownAccount(parsed.data.password);
          return null;
        }

        let passwordIsValid = false;
        try {
          passwordIsValid = await verifyPassword(
            account.passwordHash,
            parsed.data.password,
          );
        } catch {
          return null;
        }

        if (!passwordIsValid) return null;

        const activeOrganizationId = await findPrimaryOrganizationId(account.id);
        if (!activeOrganizationId) return null;
        clearLoginAttempts(account.email);

        return {
          id: account.id,
          email: account.email,
          name: account.name,
          activeOrganizationId,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) token.activeOrganizationId = user.activeOrganizationId;
      return token;
    },
    session({ session, token }) {
      if (
        session.user &&
        token.sub &&
        typeof token.activeOrganizationId === "string"
      ) {
        session.user.id = token.sub;
        session.user.activeOrganizationId = token.activeOrganizationId;
      }
      return session;
    },
  },
});
