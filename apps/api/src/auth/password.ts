import { hash, hashSync, verify } from "@node-rs/argon2";
import { randomBytes } from "node:crypto";
import { ConfigurationError } from "../config.ts";

// The native binding identifies Argon2id as algorithm 2.
const options = { algorithm: 2 as const, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashAdminPassword(password: string) {
  if (
    password.length < 15 ||
    password.length > 128 ||
    !/\S/.test(password) ||
    /^([\s\S]+?)\1+$/u.test(password)
  ) {
    throw new ConfigurationError(
      "Use a password of 15 to 128 characters that contains non-whitespace and is not a repeated pattern.",
    );
  }
  return hash(password, options);
}

export function createDummyPasswordHash() {
  return hashSync(randomBytes(32), options);
}

export function verifyAdminPassword(hash: string, password: string) {
  return hash.startsWith("$argon2id$") ? verify(hash, password) : Promise.resolve(false);
}
