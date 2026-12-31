import { describe, expect, it } from "vitest";
import {
  hashPassword,
  signUserToken,
  verifyPassword,
  verifyUserToken,
} from "../src/security.js";

describe("security primitives", () => {
  it("verifies HMAC tokens and rejects tampering", () => {
    const user = { id: "user-1", tenant_id: "tenant-1", role: "admin" };
    const token = signUserToken(user, "test-signing-secret");
    expect(verifyUserToken(token, "test-signing-secret")).toMatchObject({ sub: "user-1" });
    expect(verifyUserToken(token, "wrong-secret")).toBeNull();
    const [header, , signature] = token.split(".");
    const tamperedPayload = Buffer.from(JSON.stringify({
      sub: "user-2",
      tenant_id: "tenant-1",
      role: "admin",
      exp: Math.floor(Date.now() / 1000) + 900,
    })).toString("base64url");
    expect(verifyUserToken(`${header}.${tamperedPayload}.${signature}`, "test-signing-secret")).toBeNull();
  });

  it("hashes and verifies passwords", async () => {
    const encoded = await hashPassword("correct-password-123");
    expect(encoded).not.toContain("correct-password-123");
    await expect(verifyPassword("correct-password-123", encoded)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password-123", encoded)).resolves.toBe(false);
  });
});
