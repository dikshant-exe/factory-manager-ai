import "server-only";

import argon2 from "argon2";

export function hashPassword(password: string) {
  return argon2.hash(password, { type: argon2.argon2id });
}

export function verifyPassword(hash: string, password: string) {
  return argon2.verify(hash, password);
}

/** Spend a comparable amount of work for unknown emails to reduce timing leaks. */
export async function verifyUnknownAccount(password: string) {
  await hashPassword(password);
}
