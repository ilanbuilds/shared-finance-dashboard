// Reads and writes the same encrypted format as tools/crypto.py.
// Both are tested against tools/tests/shared_examples.json.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1.";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

function dataKey(): Buffer {
  const key = Buffer.from(process.env.DATA_KEY ?? "", "base64");
  if (key.length !== 32) throw new Error("DATA_KEY is missing or is not 32 bytes.");
  return key;
}

/** `context` says where the value belongs, so it can't be moved to another row. */
export function encrypt(text: string | number, context: string, nonce = randomBytes(NONCE_BYTES)): string {
  const cipher = createCipheriv("aes-256-gcm", dataKey(), nonce);
  cipher.setAAD(Buffer.from(context));
  const sealed = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  return VERSION + Buffer.concat([nonce, sealed, cipher.getAuthTag()]).toString("base64");
}

export function decrypt(token: string, context: string): string {
  if (!token.startsWith(VERSION)) throw new Error("This value was not encrypted by this app.");
  const raw = Buffer.from(token.slice(VERSION.length), "base64");
  const decipher = createDecipheriv("aes-256-gcm", dataKey(), raw.subarray(0, NONCE_BYTES), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(raw.subarray(-TAG_BYTES));
  try {
    return Buffer.concat([
      decipher.update(raw.subarray(NONCE_BYTES, -TAG_BYTES)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("Could not decrypt: wrong key, or the value was changed.");
  }
}
