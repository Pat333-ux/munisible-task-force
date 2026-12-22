
/**
 * Munisible Task Force 2.0
 * Agency Validation Module
 *
 * Validates agency registration payloads and participation status
 * changes before application services process them.
 */

import {
  AGENCY_STATUS_TRANSITIONS,
  type AgencyParticipationStatus,
  type AgencyRegistrationInput,
  type AgencyValidationResult,
} from "./agency.types.js";

const ALLOWED_AGENCY_TYPES = [
  "PUBLIC_HEALTH",
  "LAW_ENFORCEMENT",
  "EMERGENCY_MANAGEMENT",
  "FAMILY_SERVICES",
  "SOCIAL_SERVICES",
  "HEALTHCARE",
  "BEHAVIORAL_HEALTH",
  "HOUSING",
  "NONPROFIT",
  "GOVERNMENT",
  "COMMUNITY_ORGANIZATION",
  "OTHER",
] as const;

const MAX_NAME_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;
const MAX_PHONE_LENGTH = 40;
const MAX_SERVICE_CATEGORIES = 50;
const MAX_CATEGORY_LENGTH = 100;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidEmail(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_EMAIL_LENGTH &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  );
}

function isValidPhone(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_PHONE_LENGTH &&
    /^[+\d().\-\s]{7,40}$/.test(value.trim())
  );
}

function validateAddress(
  value: unknown,
  errors: string[],
): void {
  if (value === undefined) {
    return;
  }

  if (!isPlainObject(value)) {
    errors.push("Address must be an object.");
    return;
  }

  if (!isNonEmptyString(value.city)) {
    errors.push("Address city is required.");
  }

  if (!isNonEmptyString(value.state)) {
    errors.push("Address state is required.");
  }

  if (!isNonEmptyString(value.country)) {
    errors.push("Address country is required.");
  }

  if (
    value.street !== undefined &&
    typeof value.street !== "string"
  ) {
    errors.push("Address street must be a string.");
  }

  if (
    value.postalCode !== undefined &&
    typeof value.postalCode !== "string"
  ) {
    errors.push("Address postal code must be a string.");
  }
}

function validateContact(
  value: unknown,
  errors: string[],
): void {
  if (!isPlainObject(value)) {
    errors.push("Primary contact must be an object.");
    return;
  }

  if (!isNonEmptyString(value.name)) {
    errors.push("Primary contact name is required.");
  }

  if (
    typeof value.name === "string" &&
    value.name.length > MAX_NAME_LENGTH
  ) {
    errors.push("Primary contact name is too long.");
  }

  if (!isValidEmail(value.email)) {
    errors.push("A valid primary contact email is required.");
  }

  if (
    value.phone !== undefined &&
    !isValidPhone(value.phone)
  ) {
    errors.push("Primary contact phone number is invalid.");
  }

  if (
    value.title !== undefined &&
    (typeof value.title !== "string" ||
      value.title.length > MAX_NAME_LENGTH)
  ) {
    errors.push("Primary contact title is invalid.");
  }
}

function validateServiceCategories(
  value: unknown,
  errors: string[],
): void {
  if (!Array.isArray(value)) {
    errors.push("Service categories must be an array.");
    return;
  }

  if (value.length === 0) {
    errors.push("At least one service category is required.");
    return;
  }

  if (value.length > MAX_SERVICE_CATEGORIES) {
    errors.push("Too many service categories were supplied.");
  }

  const normalized = new Set<string>();

  for (const category of value) {
    if (
      !isNonEmptyString(category) ||
      category.length > MAX_CATEGORY_LENGTH
    ) {
      errors.push("Each service category must be a valid string.");
      continue;
    }

    const key = category.trim().toLowerCase();

    if (normalized.has(key)) {
      errors.push(`Duplicate service category: ${category}`);
    }

    normalized.add(key);
  }
}

/**
 * Validates an agency registration request.
 */
export function validateAgencyRegistration(
  input: unknown,
): AgencyValidationResult {
  const errors: string[] = [];

  if (!isPlainObject(input)) {
    return {
      valid: false,
      errors: ["Agency registration payload must be an object."],
    };
  }

  if (!isNonEmptyString(input.legalName)) {
    errors.push("Legal agency name is required.");
  } else if (input.legalName.length > MAX_NAME_LENGTH) {
    errors.push("Legal agency name is too long.");
  }

  if (!isNonEmptyString(input.displayName)) {
    errors.push("Agency display name is required.");
  } else if (input.displayName.length > MAX_NAME_LENGTH) {
    errors.push("Agency display name is too long.");
  }

  if (
    typeof input.agencyType !== "string" ||
    !ALLOWED_AGENCY_TYPES.includes(
      input.agencyType as (typeof ALLOWED_AGENCY_TYPES)[number],
    )
  ) {
    errors.push("Agency type is not supported.");
  }

  validateContact(input.primaryContact, errors);
  validateAddress(input.address, errors);
  validateServiceCategories(input.serviceCategories, errors);

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Returns whether an agency participation transition is permitted
 * by the application's defined transition model.
 *
 * Authorization must be checked separately by the service layer.
 */
export function validateAgencyStatusTransition(
  currentStatus: AgencyParticipationStatus,
  nextStatus: AgencyParticipationStatus,
): AgencyValidationResult {
  if (
    !Object.prototype.hasOwnProperty.call(
      AGENCY_STATUS_TRANSITIONS,
      currentStatus,
    ) ||
    !Object.prototype.hasOwnProperty.call(
      AGENCY_STATUS_TRANSITIONS,
      nextStatus,
    )
  ) {
    return {
      valid: false,
      errors: ["Unknown agency participation status."],
    };
  }

  const allowed = AGENCY_STATUS_TRANSITIONS[currentStatus];

  if (!allowed.includes(nextStatus)) {
    return {
      valid: false,
      errors: [
        `Transition from ${currentStatus} to ${nextStatus} is not permitted.`,
      ],
    };
  }

  return {
    valid: true,
    errors: [],
  };
}

/**
 * Normalizes registration data after successful validation.
 */
export function normalizeAgencyRegistration(
  input: AgencyRegistrationInput,
): AgencyRegistrationInput {
  return {
    legalName: input.legalName.trim(),
    displayName: input.displayName.trim(),
    agencyType: input.agencyType,

    primaryContact: {
      name: input.primaryContact.name.trim(),
      title: input.primaryContact.title?.trim(),
      email: input.primaryContact.email.trim().toLowerCase(),
      phone: input.primaryContact.phone?.trim(),
    },

    address: input.address
      ? {
          street: input.address.street?.trim(),
          city: input.address.city.trim(),
          state: input.address.state.trim(),
          postalCode: input.address.postalCode?.trim(),
          country: input.address.country.trim(),
        }
      : undefined,

    serviceCategories: input.serviceCategories.map(
      (category) => category.trim(),
    ),
  };
}
