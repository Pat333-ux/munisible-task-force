import {
  describe,
  it,
  expect,
  beforeAll,
} from "vitest";

import {
  generateKeyPairSync,
} from "node:crypto";

import {
  Ed25519AgencyAuditAnchorSigner,
} from "../../src/agency/agency.audit.anchor.signer";

import type {
  AgencyAuditAnchor,
  AuditAnchorVerificationKey,
  SignedAgencyAuditAnchor,
} from "../../src/agency/agency.audit.anchor.signer";

const FIXED_DATE = new Date("2026-12-22T12:00:00.000Z");

const ANCHOR_HASH = "a".repeat(64);

describe("Ed25519AgencyAuditAnchorSigner", () => {
  let signer: Ed25519AgencyAuditAnchorSigner;
  let verificationKey: AuditAnchorVerificationKey;

  let anchor: AgencyAuditAnchor;

  beforeAll(() => {
    const keyPair = generateKeyPairSync("ed25519");

    const privateKeyPem = keyPair.privateKey.export({
      type: "pkcs8",
      format: "pem",
    }).toString();

    const publicKeyPem = keyPair.publicKey.export({
      type: "spki",
      format: "pem",
    }).toString();

    signer = new Ed25519AgencyAuditAnchorSigner(
      {
        keyId: "agency-audit-key-001",
        privateKeyPem,
      },
      () => FIXED_DATE
    );

    verificationKey = {
      keyId: "agency-audit-key-001",
      publicKeyPem,
    };

    anchor = {
      id: "anchor-001",
      sequence: 1,
      eventId: "event-001",
      chainHeadHash: "b".repeat(64),
      previousAnchorHash: "0".repeat(64),
      anchorHash: ANCHOR_HASH,
      createdAt: FIXED_DATE.toISOString(),
      createdBy: "platform-admin-001",
    };
  });

  it("creates a signed checkpoint", async () => {
    const result = await signer.signAnchor(anchor);

    expect(result.anchorId).toBe(anchor.id);
    expect(result.anchorHash).toBe(anchor.anchorHash);
    expect(result.algorithm).toBe("Ed25519");
    expect(result.signature).toBeTruthy();
  });

  it("uses the configured signing key identifier", async () => {
    const result = await signer.signAnchor(anchor);

    expect(result.keyId).toBe("agency-audit-key-001");
  });

  it("uses the configured signing clock", async () => {
    const result = await signer.signAnchor(anchor);

    expect(result.signedAt).toBe(FIXED_DATE.toISOString());
  });

  it("produces a signature that verifies successfully", async () => {
    const signed = await signer.signAnchor(anchor);

    const result = await signer.verifySignature(
      anchor,
      signed,
      verificationKey
    );

    expect(result.valid).toBe(true);
    expect(result.anchorId).toBe(anchor.id);
  });

  it("rejects a modified checkpoint hash", async () => {
    const signed = await signer.signAnchor(anchor);

    const modifiedAnchor = {
      ...anchor,
      anchorHash: "c".repeat(64),
    };

    const result = await signer.verifySignature(
      modifiedAnchor,
      signed,
      verificationKey
    );

    expect(result.valid).toBe(false);
    expect(result.reason).toBe(
      "Signed checkpoint does not match anchor"
    );
  });

  it("rejects a signature from another signing key", async () => {
    const signed = await signer.signAnchor(anchor);

    const anotherKeyPair = generateKeyPairSync("ed25519");

    const wrongVerificationKey = {
      keyId: "agency-audit-key-002",
      publicKeyPem: anotherKeyPair.publicKey.export({
        type: "spki",
        format: "pem",
      }).toString(),
    };

    const result = await signer.verifySignature(
      anchor,
      signed,
      wrongVerificationKey
    );

    expect(result.valid).toBe(false);
    expect(result.reason).toBe(
      "Signing key identity mismatch"
    );
  });

  it("rejects a corrupted signature", async () => {
    const signed = await signer.signAnchor(anchor);

    const corrupted: SignedAgencyAuditAnchor = {
      ...signed,
      signature: Buffer.from("corrupted-signature").toString(
        "base64"
      ),
    };

    const result = await signer.verifySignature(
      anchor,
      corrupted,
      verificationKey
    );

    expect(result.valid).toBe(false);
  });

  it("rejects a mismatched anchor identifier", async () => {
    const signed = await signer.signAnchor(anchor);

    const modified = {
      ...signed,
      anchorId: "different-anchor",
    };

    const result = await signer.verifySignature(
      anchor,
      modified,
      verificationKey
    );

    expect(result.valid).toBe(false);
  });

  it("rejects an unsupported signature algorithm", async () => {
    const signed = await signer.signAnchor(anchor);

    const modified = {
      ...signed,
      algorithm: "RSA" as "Ed25519",
    };

    const result = await signer.verifySignature(
      anchor,
      modified,
      verificationKey
    );

    expect(result.valid).toBe(false);
  });

  it("rejects invalid signing timestamps", async () => {
    const signed = await signer.signAnchor(anchor);

    const modified = {
      ...signed,
      signedAt: "not-a-date",
    };

    const result = await signer.verifySignature(
      anchor,
      modified,
      verificationKey
    );

    expect(result.valid).toBe(false);
    expect(result.reason).toBe("Invalid signature metadata");
  });

  it("rejects an empty anchor identifier", async () => {
    const invalidAnchor = {
      ...anchor,
      id: "",
    };

    await expect(
      signer.signAnchor(invalidAnchor)
    ).rejects.toThrow("Invalid audit anchor");
  });

  it("rejects malformed anchor hashes", async () => {
    const invalidAnchor = {
      ...anchor,
      anchorHash: "invalid",
    };

    await expect(
      signer.signAnchor(invalidAnchor)
    ).rejects.toThrow("Invalid audit anchor");
  });

  it("rejects incomplete signing key configuration", () => {
    expect(
      () =>
        new Ed25519AgencyAuditAnchorSigner({
          keyId: "",
          privateKeyPem: "",
        })
    ).toThrow("Signing key configuration is incomplete");
  });

  it("does not reveal private key material in signatures", async () => {
    const signed = await signer.signAnchor(anchor);

    expect(JSON.stringify(signed)).not.toContain(
      "PRIVATE KEY"
    );
  });
});
