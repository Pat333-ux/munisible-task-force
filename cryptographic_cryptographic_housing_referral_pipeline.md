Standard Operating Procedure & Technical Specification: Cryptographic Housing Referral Pathway

Document ID: IND-MTF-HA-SOP-2026-004

Organization: Indiana Municipal Task Force on Housing & Local Housing Authorities

Target Audience: Task Force Referral Partners, Housing Authority Intake Officers, System Engineers

Classification: Standard Operating Procedure (SOP) & Architecture Overview

1. Executive Summary & Context

To ensure the highest standard of equity, transparency, and data integrity for Indiana citizens, the Municipal Task Force on Housing introduces a Cryptographically Approved Referral Pathway.

This system replaces vulnerable paper or plain-email referral pathways with zero-knowledge, cryptographically signed credentials. It enables referring organizations (shelters, social service agencies, healthcare networks, veterans' groups) to issue verifiable housing readiness credentials directly to citizens, allowing automated, tamper-proof intake and queue verification by the Housing Authority.

2. Organization Referral Network Architecture

2.1 Authorized Referring Partners (Issuers)

Referrals must originate from verified entities registered within the Indiana Municipal Housing Trust Network (IMHTN):

Tier 1: Emergency Shelters & Crisis Intervention Partners

Tier 2: Healthcare & Medical-Legal Partnerships

Tier 3: Department of Veterans Affairs / Supportive Services for Veteran Families (SSVF)

Tier 4: Municipal Courts & Diversion Programs

2.2 Roles in the Cryptographic Pipeline

Holder (Citizen): Holds a decentralized identity (DID) or verified wallet claim containing encrypted intake data.

Issuer (Referring Agency): Evaluates citizen eligibility, generates a standardized referral payload, signs it using a asymmetric private key stored in a Hardware Security Module (HSM).

Verifier (Housing Authority System): Validates the cryptographic signature against the public registry, verifies zero-knowledge proofs (ZKPs), and places the citizen into the prioritized queue automatically.

3. End-to-End Referral & Approval Pipeline

 [ Citizen / Applicant ]
          │
          ▼
 1. Eligibility Evaluation (Referring Org)
          │
          ▼
 2. Issue Cryptographic Credential (ZKP / Ed25519 Signed Payload)
          │
          ▼
 3. Submit Credential to Municipal Pipeline Interface
          │
          ▼
 4. Automated Verification Engine (Signature & Policy Check)
          │
          ▼
 5. Cryptographic Queue Assignment & Verification Log (Immutable Audit Trail)
          │
          ▼
 [ Housing Authority Placement & Voucher Issuance ]


Step-by-Step Workflow

Step 1: Partner Intake & Identity Verification

The referring agency conducts standard casework and intakes citizen data. Instead of transmitting PII directly over unencrypted channels, the agency hashes sensitive data locally.

Step 2: Credential Issuance

The agency application generates a W3C-compliant Verifiable Credential (VC) containing:

Anonymized referral priority weight (e.g., homelessness duration, disability status, veteran status).

Timestamp and validity window.

Agency Public Key Identifier (did:indiana:housing:agency:...).

Step 3: Submission to Task Force Pipeline

The referral payload is submitted via secure API to the Municipal Task Force verification gateway.

Step 4: Cryptographic Validation

The gateway automatically:

Verifies the Issuer's cryptographic signature against the active Indiana Municipal Trusted Registry.

Verifies the payload payload hash to ensure zero tampering.

Evaluates Zero-Knowledge Proofs (ZKPs) for priority criteria without revealing unnecessary underlying personal details (preserving privacy under HIPAA and Fair Housing guidelines).

Step 5: Queue Placement & Instant Approval

Upon signature validation, the request receives a Cryptographic Proof of Approval (CPA). The referral is locked into the priority placement queue with an immutable timestamp, eliminating administrative delay or manual tampering.

4. Technical Data Standard & Cryptographic Payload

Below is the standard JSON-LD Schema required for referring organizations submitting credentials to the task force pipeline.

{
  "@context": [
    "https://www.w3.org/2018/credentials/v1",
    "https://schema.in.gov/housing/v1"
  ],
  "id": "urn:uuid:f81d4fae-7dec-11d0-a765-00a0c91e6bf6",
  "type": ["VerifiableCredential", "HousingReferralCredential"],
  "issuer": "did:indiana:org:indy-shelter-network-04",
  "issuanceDate": "2026-11-27T10:45:00Z",
  "expirationDate": "2027-05-27T10:45:00Z",
  "credentialSubject": {
    "id": "did:indiana:citizen:anon-hash-88a912c3",
    "referralPriorityScore": 95,
    "jurisdictionCode": "IN-47807",
    "housingCategory": "PERMANENT_SUPPORTIVE_HOUSING",
    "verifiedCriteria": {
      "isVeteran": true,
      "chronicallyHomeless": true,
      "incomeVerified": true
    }
  },
  "proof": {
    "type": "Ed25519Signature2020",
    "created": "2026-11-27T10:45:02Z",
    "verificationMethod": "did:indiana:org:indy-shelter-network-04#keys-1",
    "proofPurpose": "assertionMethod",
    "proofValue": "z3jGq...mK9P0LqR9vXn7uT..."
  }
}


5. Security, Privacy & Fair Housing Compliance

Privacy by Design (Zero-Knowledge Proofs): Citizen identity (SSN, legal name) remains stored in encrypted local enclaves. The Housing Authority pipeline processes and proves eligibility criteria mathematically without storing unencrypted PII in public logs.

Anti-Fraud Guarantee: Because referrals require cryptographic signatures from authorized key holders, unauthorized or forged referral letters are mathematically impossible to inject into the pipeline.

Auditability: Every referral transaction generates an append-only cryptographic audit record. Local housing authorities can audit prioritization algorithms and prove compliance with federal and state non-discrimination mandates.

6. Action Plan for Implementation

Phase 1 (Setup): Onboard initial partner agencies with Ed25519 cryptographic keypairs and HSM access.

Phase 2 (Integration): Deploy verification API endpoint to the Municipal Task Force core repository.

Phase 3 (Pilot): Run dual-intake trial (paper/traditional vs. cryptographic referral) across selected Indiana municipalities.

Phase 4 (Full Deployment): Require all priority referrals to be cryptographically verified prior to housing queue 
