/**
 * Agency Audit Anchor Signer
 *
 * Signs cryptographic audit checkpoints using an authorized
 * asymmetric private key.
 *
 * Algorithm: Ed25519
 *
 * Security:
 * - Private keys are never returned by this interface.
 * - Public keys are used for independent verification.
 * - Key identifiers support rotation.
 * - Signatures are stored separately from the anchor hash.
 */

import {
  sign,
  verify,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
} from "node:crypto";

import type {
  AgencyAuditAnchor,
} from "./agency.audit.anchor";

export interface AuditAnchorSigningKey {
  keyId: string;
  privateKeyPem: string;
}

export interface AuditAnchorVerificationKey {
  keyId: string;
  publicKeyPem: string;
}

export interface SignedAgencyAuditAnchor {
  anchorId: string;
  anchorHash: string;
  keyId: string;
  algorithm: "Ed25519";
  signature: string;
  signedAt: string;
}

export interface AnchorSignatureVerification {
  valid: boolean;
  anchorId: string;
  keyId: string;
  reason?: string;
}

export interface AgencyAuditAnchorSigner {
  signAnchor(
    anchor: AgencyAuditAnchor
  ): Promise<SignedAgencyAuditAnchor>;

  verifySignature(
    anchor: AgencyAuditAnchor,
    signature: SignedAgencyAuditAnchor,
    verificationKey: AuditAnchorVerificationKey
  ): Promise<AnchorSignatureVerification>;
}

function validateAnchor(
  anchor: AgencyAuditAnchor
): void {
  if (
    !anchor ||
    typeof anchor.id !== "string" ||
    !anchor.id.trim() ||
    !/^[a-f0-9]{64}$/.test(anchor.anchorHash)
  ) {
    throw new Error("Invalid audit anchor");
  }
}

function createSigningKey(
  pem: string
): KeyObject {
  try {
    const key = createPrivateKey(pem);

    if (key.asymmetricKeyType !== "ed25519") {
      throw new Error("Unsupported signing algorithm");
    }

    return key;
  } catch {
    throw new Error("Unable to load authorized signing key");
  }
}

function createVerificationKey(
  pem: string
): KeyObject {
  try {
    const key = createPublicKey(pem);

    if (key.asymmetricKeyType !== "ed25519") {
      throw new Error("Unsupported verification algorithm");
    }

    return key;
  } catch {
    throw new Error("Unable to load verification key");
  }
}

export class Ed25519AgencyAuditAnchorSigner
  implements AgencyAuditAnchorSigner
{
  constructor(
    private readonly signingKey: AuditAnchorSigningKey,
    private readonly clock: () => Date = () => new Date()
  ) {
    if (
      !signingKey.keyId ||
      !signingKey.keyId.trim() ||
      !signingKey.privateKeyPem
    ) {
      throw new Error("Signing key configuration is incomplete");
    }
  }

  async signAnchor(
    anchor: AgencyAuditAnchor
  ): Promise<SignedAgencyAuditAnchor> {
    validateAnchor(anchor);

    const privateKey = createSigningKey(
      this.signingKey.privateKeyPem
    );

    const signedAt = this.clock();

    if (
      !(signedAt instanceof Date) ||
      !Number.isFinite(signedAt.getTime())
    ) {
      throw new Error("Invalid signing timestamp");
    }

    const payload = Buffer.from(
      `${anchor.id}:${anchor.anchorHash}`,
      "utf8"
    );

    const signature = sign(
      null,
      payload,
      privateKey
    ).toString("base64");

    return {
      anchorId: anchor.id,
      anchorHash: anchor.anchorHash,
      keyId: this.signingKey.keyId,
      algorithm: "Ed25519",
      signature,
      signedAt: signedAt.toISOString(),
    };
  }

  async verifySignature(
    anchor: AgencyAuditAnchor,
    signedAnchor: SignedAgencyAuditAnchor,
    verificationKey: AuditAnchorVerificationKey
  ): Promise<AnchorSignatureVerification> {
    try {
      validateAnchor(anchor);

      if (
        signedAnchor.anchorId !== anchor.id ||
        signedAnchor.anchorHash !== anchor.anchorHash
      ) {
        return {
          valid: false,
          anchorId: anchor.id,
          keyId: verificationKey.keyId,
          reason: "Signed checkpoint does not match anchor",
        };
      }

      if (
        signedAnchor.keyId !== verificationKey.keyId ||
        signedAnchor.algorithm !== "Ed25519"
      ) {
        return {
          valid: false,
          anchorId: anchor.id,
          keyId: verificationKey.keyId,
          reason: "Signing key identity mismatch",
        };
      }

      if (
        !signedAnchor.signature ||
        !Number.isFinite(Date.parse(signedAnchor.signedAt))
      ) {
        return {
          valid: false,
          anchorId: anchor.id,
          keyId: verificationKey.keyId,
          reason: "Invalid signature metadata",
        };
      }

      const publicKey = createVerificationKey(
        verificationKey.publicKeyPem
      );

      const payload = Buffer.from(
        `${anchor.id}:${anchor.anchorHash}`,
        "utf8"
      );

      const signatureBytes = Buffer.from(
        signedAnchor.signature,
        "base64"
      );

      const valid = verify(
        null,
        payload,
        publicKey,
        signatureBytes
      );

      return {
        valid,
        anchorId: anchor.id,
        keyId: verificationKey.keyId,
        ...(valid ? {} : {
          reason: "Digital signature verification failed",
        }),
      };
    } catch {
      return {
        valid: false,
        anchorId: anchor?.id ?? "unknown",
        keyId: verificationKey?.keyId ?? "unknown",
        reason: "Signature verification could not be completed",
      };
    }
  }
}
