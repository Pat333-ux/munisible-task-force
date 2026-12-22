# Agency Audit Anchor Publication Operations

**Repository:** `munisible-task-force`  
**Division:** Agency Governance and Audit Integrity  
**Document Classification:** Operational Governance Standard  
**Version:** 1.0.0  
**Status:** Proposed implementation standard  
**Organization:** New World Order Health and Wellbeing Ministries DAO, LLC

---

## 1. Purpose

This standard establishes operational controls for the creation, signing, publication, verification, and preservation of agency audit checkpoints.

The objective is to provide a verifiable integrity record for authorized administrative actions without unnecessarily disclosing resident information, protected records, or confidential agency communications.

An audit checkpoint demonstrates that a particular recorded digital state has been cryptographically represented. It does not independently establish the accuracy, legality, completeness, or fairness of the underlying activity.

## 2. Scope

This standard applies to:

- Agency audit event repositories.
- Audit hash-chain services.
- Independent chain verification.
- Audit anchor creation.
- Ed25519 checkpoint signing.
- External checkpoint publication.
- Publication receipt storage.
- Authorized audit verification.
- Operational recovery and incident handling.

It applies to development, testing, staging, and production environments, with stricter controls required for production.

## 3. System Components

The publication process uses the following components:

| Component | Responsibility |
|---|---|
| Agency Audit Service | Records authorized agency events |
| Audit Chain Service | Links audit events through cryptographic hashes |
| Independent Chain Verifier | Checks chain integrity |
| Anchor Service | Creates checkpoint records |
| Anchor Signer | Signs checkpoint hashes using Ed25519 |
| Publication Provider | Receives signed checkpoint metadata |
| Publication Repository | Stores external publication receipts |
| Audit API | Controls authorized publication and retrieval |

Each component must have a defined operational owner and documented failure procedure.

## 4. Checkpoint Creation

Before a checkpoint is eligible for publication:

1. The audit chain must be independently verified.
2. The chain verifier must return a successful integrity result.
3. The checkpoint must identify its sequence and chain-head hash.
4. The checkpoint must include the preceding anchor hash.
5. The checkpoint must be persisted in the authorized anchor repository.
6. The checkpoint must be signed by an approved signing key.

A checkpoint must not be published when chain verification fails or when its required metadata is incomplete.

## 5. Signing-Key Custody

Private signing keys are security-critical assets.

Production keys must:

- Be generated using an approved cryptographic process.
- Be stored in a managed key-management system or hardware security module where available.
- Never be committed to GitHub.
- Never be embedded in application source code.
- Never be placed in ordinary application logs.
- Be accessible only to explicitly authorized services and personnel.
- Be rotated under a documented key-management schedule.
- Have documented revocation and replacement procedures.

The application must identify the signing key through a non-secret key identifier.

Public verification keys should be retained in a controlled registry so that historical signatures remain independently verifiable.

## 6. Publication Data Restrictions

The publication request must contain only information necessary to establish checkpoint integrity.

Permitted fields include:

- Anchor identifier.
- Sequence number.
- Anchor hash.
- Chain-head hash.
- Previous anchor hash.
- Digital signature.
- Signing-key identifier.
- Signature algorithm.
- Signature timestamp.
- Idempotency key.

The publication request must not include:

- Resident names.
- Home addresses.
- Telephone numbers.
- Medical records.
- Medicaid or SNAP identifiers.
- Case narratives.
- Social Security numbers.
- Individual benefit determinations.
- Confidential agency investigation details.

Any proposed additional publication field requires privacy and security review before implementation.

## 7. Publication Authorization

Publication operations require authenticated users and explicit authorization.

The required permissions are:

- `audit:export` for publication.
- `audit:read` for publication receipt retrieval.

The platform authorization service must verify the user's active status, assigned role, applicable agency scope, and current permission grants.

A route handler must never treat a user-provided role or agency identifier as proof of authorization.

All denied publication attempts should be recorded in the internal security audit system.

## 8. Publication Procedure

The authorized publication workflow is:

1. An authorized administrator requests publication.
2. The API authenticates the request.
3. The authorization layer checks publication permission.
4. The system retrieves the persisted anchor.
5. The system obtains the approved signature.
6. The publisher creates an idempotency key.
7. The external provider receives the integrity metadata.
8. The provider returns a publication receipt.
9. The receipt is validated.
10. The receipt is stored in the local publication repository.
11. The operation is recorded in the internal audit system.

Publication must not be reported as successful until the provider receipt has been validated and persisted.

## 9. External Publication Verification

An independent verifier should be able to:

- Retrieve the external publication record.
- Compare its anchor hash with the locally retained checkpoint.
- Verify the Ed25519 signature using the public verification key.
- Confirm the signing-key identifier.
- Confirm the sequence and chain-head reference.
- Verify the preceding anchor relationship.
- Record the verification result.

The external provider must not be treated as the sole source of truth.

Where feasible, checkpoint evidence should be retained in more than one independently administered location.

## 10. Failed Publication and Recovery

Publication failures must not cause internal audit records to be deleted or rewritten.

| Failure | Required response |
|---|---|
| Provider unavailable | Retain checkpoint and retry under controlled policy |
| Invalid signature | Stop publication and initiate security review |
| Invalid receipt | Reject receipt and investigate provider response |
| Database persistence failure | Preserve provider response securely and reconcile |
| Duplicate publication | Retrieve and reconcile the original receipt |
| Verification failure | Suspend publication and investigate chain integrity |
| Signing key unavailable | Stop signing operations and follow key recovery procedure |

Retries must use the same idempotency key for the same checkpoint.

A failed external publication must never be represented as a successful external verification.

## 11. Key Compromise Response

If a signing key is suspected to be compromised:

1. Suspend use of the affected key.
2. Notify the designated security and governance authorities.
3. Preserve relevant audit and access records.
4. Identify checkpoints signed by the affected key.
5. Determine the suspected compromise period.
6. Generate and register a replacement key.
7. Verify historical checkpoints using retained public keys.
8. Document any required re-signing or supplemental attestations.
9. Publish a security incident report through authorized channels.

Historical signatures must not be silently replaced.

## 12. Retention and Records Management

Publication receipts, anchor records, public verification keys, and relevant operational records must be retained according to an approved records-retention schedule.

Retention must account for:

- Applicable public-records requirements.
- Privacy and confidentiality obligations.
- Litigation holds.
- Contractual obligations.
- Agency-specific retention requirements.
- Security incident preservation requirements.

A cryptographic immutability control must not override a lawful requirement to restrict access, correct inaccurate source records, or dispose of information when legally required.

## 13. Monitoring and Oversight

Operational monitoring should include:

- Publication success and failure rates.
- Pending publication count.
- Time between checkpoint creation and publication.
- Signature verification failures.
- Duplicate publication attempts.
- Key rotation events.
- Unauthorized access attempts.
- External provider availability.
- Receipt reconciliation failures.

Monitoring dashboards must avoid displaying resident-level information unless an independently approved operational need exists.

## 14. Governance Responsibilities

The following responsibilities must be assigned before production deployment:

**Platform Administration**
- Maintain publication configuration.
- Approve provider integrations.
- Review publication status.

**Security Administration**
- Manage signing-key custody.
- Monitor security events.
- Coordinate compromise response.

**Agency Governance**
- Review authorized access.
- Establish agency participation requirements.
- Approve applicable retention and oversight policies.

**Independent Review**
- Verify checkpoint integrity.
- Review publication evidence.
- Document verification limitations and exceptions.

No agency should be represented as having approved or adopted this standard without its documented authorization.

## 15. Production Readiness Requirements

The following items must be completed before production publication:

- [ ] Concrete external publication provider selected.
- [ ] Provider authentication and credentials secured.
- [ ] Ed25519 signing integrated with managed key custody.
- [ ] Signature verification independently tested.
- [ ] Publication repository connected to durable storage.
- [ ] Database uniqueness and idempotency constraints enforced.
- [ ] Retry and reconciliation worker implemented.
- [ ] Chain verification required before checkpoint publication.
- [ ] API authentication and authorization integrated.
- [ ] Security and privacy review completed.
- [ ] Operational monitoring configured.
- [ ] Incident response procedures approved.
- [ ] Backup and recovery procedures tested.
- [ ] Independent security assessment completed.

## 16. Limitations and Assurance Statement

A published audit anchor provides evidence that a particular hash was submitted to an external publication provider.

It does not prove that the source event was truthful, that an agency acted lawfully, that a resident received a service, or that a program achieved a particular wellbeing outcome.

Those questions require separate evidence, operational controls, independent review, and appropriate legal or administrative processes.

The publication system is an integrity-supporting
