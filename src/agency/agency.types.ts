
/**
 * Munisible Task Force 2.0
 * Agency Domain Types
 *
 * Defines the foundational agency identity, participation,
 * authorization, and access-control types.
 *
 * Security note:
 * These types define application contracts. They do not
 * independently enforce authorization or validate input.
 */

export type AgencyId = string;
export type AgencyUserId = string;
export type ResidentReference = string;
export type ReferralId = string;
export type AuthorizationId = string;
export type AuditEventId = string;

export type ISODateTime = string;

/**
 * Agency participation lifecycle.
 */
export type AgencyParticipationStatus =
  | "PROSPECTIVE"
  | "INVITED"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "ACTIVE"
  | "SUSPENDED"
  | "TERMINATED";

/**
 * Categories of organizations that may participate.
 */
export type AgencyCategory =
  | "PUBLIC_HEALTH"
  | "PUBLIC_SAFETY"
  | "GOVERNMENT"
  | "SOCIAL_SERVICES"
  | "HEALTHCARE"
  | "MENTAL_HEALTH"
  | "HOUSING"
  | "NONPROFIT"
  | "COMMUNITY_ORGANIZATION"
  | "EDUCATION"
  | "OTHER";

/**
 * Platform permission roles.
 */
export type AgencyRole =
  | "PLATFORM_ADMIN"
  | "AGENCY_ADMIN"
  | "CASE_COORDINATOR"
  | "SERVICE_PROVIDER"
  | "AUDITOR"
  | "RESIDENT";

/**
 * Information classification.
 */
export type DataClassification =
  | "PUBLIC"
  | "INTERNAL"
  | "CONFIDENTIAL"
  | "RESTRICTED";

/**
 * Agency registration record.
 */
export interface AgencyRecord {
  readonly id: AgencyId;
  readonly legalName: string;
  readonly displayName: string;
  readonly category: AgencyCategory;

  readonly jurisdiction: {
    readonly country: string;
    readonly state: string;
    readonly county?: string;
    readonly serviceArea?: readonly string[];
  };

  readonly participationStatus: AgencyParticipationStatus;

  readonly primaryContact: {
    readonly name: string;
    readonly email: string;
    readonly phone?: string;
  };

  readonly designatedRepresentative?: {
    readonly name: string;
    readonly title: string;
    readonly email: string;
  };

  readonly approvedServiceCategories: readonly string[];

  readonly createdAt: ISODateTime;
  readonly updatedAt: ISODateTime;

  readonly approvedAt?: ISODateTime;
  readonly suspendedAt?: ISODateTime;
  readonly terminatedAt?: ISODateTime;
}

/**
 * Agency user assignment.
 */
export interface AgencyUserAssignment {
  readonly id: string;
  readonly agencyId: AgencyId;
  readonly userId: AgencyUserId;
  readonly role: AgencyRole;

  readonly permissions: readonly AgencyPermission[];

  readonly assignedAt: ISODateTime;
  readonly expiresAt?: ISODateTime;

  readonly assignedBy: AgencyUserId;
  readonly active: boolean;
}

/**
 * Explicit permissions available to authorized users.
 */
export type AgencyPermission =
  | "AGENCY_VIEW"
  | "AGENCY_UPDATE"
  | "AGENCY_USER_MANAGE"
  | "REFERRAL_CREATE"
  | "REFERRAL_VIEW"
  | "REFERRAL_UPDATE"
  | "REFERRAL_ASSIGN"
  | "SERVICE_STATUS_UPDATE"
  | "CONSENT_VIEW"
  | "CONSENT_MANAGE"
  | "AUDIT_VIEW"
  | "REPORT_VIEW";

/**
 * Approved information-sharing purposes.
 */
export type DataSharingPurpose =
  | "SERVICE_REFERRAL"
  | "HOUSING_ASSISTANCE"
  | "HEALTHCARE_COORDINATION"
  | "FAMILY_SUPPORT"
  | "PUBLIC_BENEFIT_NAVIGATION"
  | "CRISIS_RESPONSE"
  | "OTHER_APPROVED_PURPOSE";

/**
 * Reference to a resident authorization.
 *
 * This object is a reference, not proof that consent
 * or another legal basis is valid.
 */
export interface AuthorizationReference {
  readonly authorizationId: AuthorizationId;
  readonly residentReference: ResidentReference;

  readonly originatingAgencyId: AgencyId;
  readonly receivingAgencyId: AgencyId;

  readonly purpose: DataSharingPurpose;
  readonly dataCategories: readonly DataClassification[];

  readonly grantedAt: ISODateTime;
  readonly expiresAt?: ISODateTime;
  readonly revokedAt?: ISODateTime;

  readonly status:
    | "PENDING"
    | "GRANTED"
    | "EXPIRED"
    | "REVOKED"
    | "DENIED";
}

/**
 * Agency-scoped authorization context.
 */
export interface AgencyAuthorizationContext {
  readonly userId: AgencyUserId;
  readonly agencyId: AgencyId;
  readonly role: AgencyRole;
  readonly permissions: readonly AgencyPermission[];

  readonly authenticatedAt: ISODateTime;
  readonly requestId: string;
}

/**
 * Minimum-information referral coordination record.
 *
 * Sensitive source documents should remain with
 * the agency that owns them unless separately authorized.
 */
export interface AgencyReferralReference {
  readonly id: ReferralId;

  readonly originatingAgencyId: AgencyId;
  readonly receivingAgencyId: AgencyId;

  readonly residentReference: ResidentReference;
  readonly serviceCategory: string;

  readonly purpose: DataSharingPurpose;
  readonly authorizationId?: AuthorizationId;

  readonly classification: DataClassification;

  readonly status:
    | "DRAFT"
    | "SUBMITTED"
    | "ACCEPTED"
    | "IN_PROGRESS"
    | "COMPLETED"
    | "DECLINED"
    | "CANCELLED";

  readonly createdAt: ISODateTime;
  readonly updatedAt: ISODateTime;
}

/**
 * Audit event for agency-related operations.
 */
export interface AgencyAuditEvent {
  readonly id: AuditEventId;

  readonly agencyId: AgencyId;
  readonly actorUserId: AgencyUserId;

  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string;

  readonly requestId: string;
  readonly occurredAt: ISODateTime;

  readonly outcome: "SUCCESS" | "DENIED" | "FAILURE";

  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

/**
 * Agency registration input.
 *
 * Lifecycle fields are assigned by the service layer,
 * not supplied by an ordinary registration request.
 */
export type CreateAgencyInput = Pick<
  AgencyRecord,
  | "legalName"
  | "displayName"
  | "category"
  | "jurisdiction"
  | "primaryContact"
  | "approvedServiceCategories"
>;

/**
 * Restricted agency profile update.
 */
export type UpdateAgencyInput = Partial<
  Pick<
    AgencyRecord,
    | "displayName"
    | "primaryContact"
    | "designatedRepresentative"
    | "approvedServiceCategories"
  >
>;
