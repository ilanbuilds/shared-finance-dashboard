import { beforeEach, expect, test } from "vitest";
import { decrypt, encrypt } from "@/lib/crypto";
import examples from "../tools/tests/shared_examples.json";

beforeEach(() => {
  process.env.DATA_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString("base64");
});

test.each(examples.encryption)("matches Python for $context", (example) => {
  const nonce = Buffer.from(example.nonce, "base64");
  expect(encrypt(example.text, example.context, nonce)).toBe(example.encrypted);
  expect(decrypt(example.encrypted, example.context)).toBe(example.text);
});

test("a value can't be moved to another row or read with the wrong key", () => {
  const token = encrypt(500, "row 1");
  expect(() => decrypt(token, "row 2")).toThrow("Could not decrypt");
  process.env.DATA_KEY = Buffer.alloc(32, 9).toString("base64");
  expect(() => decrypt(token, "row 1")).toThrow("wrong key");
});
