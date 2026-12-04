import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      activeOrganizationId: string;
    } & DefaultSession["user"];
  }

  interface User {
    activeOrganizationId: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    activeOrganizationId?: string;
  }
}

export {};
