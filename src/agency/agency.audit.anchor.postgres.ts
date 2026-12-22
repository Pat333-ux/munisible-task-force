/**
 * Agency Audit Anchor PostgreSQL Adapter
 *
 * Connects the agency audit-anchor storage abstraction
 * to the PostgreSQL agency_audit_anchors table.
 *
 * Production requirements:
 * - Use parameterized SQL.
 * - Use a restricted database role.
 * - Enforce database uniqueness constraints.
 * - Keep database credentials outside source control.
 */

import type {
  AgencyAuditAnchor,
} from "./agency.audit.anchor";

import type {
  AuditAnchorStorage,
} from "./agency.audit.anchor.repository";

import {
  DuplicateAuditAnchorError,
  DuplicateAuditAnchorSequenceError,
  AuditAnchorStorageError,
} from "./agency.audit.anchor.repository";

export interface PostgreSQLQueryResult<Row> {
  rows: Row[];
  rowCount: number | null;
}

export interface PostgreSQLClient {
  query<Row = Record<string, unknown>>(
    sql: string,
    parameters?: unknown[]
  ): Promise<PostgreSQLQueryResult<Row>>;
}

interface AgencyAuditAnchorRow {
  id: string;
  sequence: number | string;
  event_id: string;
  chain_head_hash: string;
  previous_anchor_hash: string;
  anchor_hash: string;
  created_at: Date | string;
  created_by: string;
  external_reference: string | null;
}

function mapDatabaseRow(
  row: AgencyAuditAnchorRow
): AgencyAuditAnchor {
  const sequence = Number(row.sequence);

  if (!Number.isSafeInteger(sequence)) {
    throw new AuditAnchorStorageError(
      "Invalid sequence returned by database"
    );
  }

  const createdAt =
    row.created_at instanceof Date
      ? row.created_at.toISOString()
      : new Date(row.created_at).toISOString();

  return {
    id: row.id,
    sequence,
    eventId: row.event_id,
    chainHeadHash: row.chain_head_hash.trim(),
    previousAnchorHash: row.previous_anchor_hash.trim(),
    anchorHash: row.anchor_hash.trim(),
    createdAt,
    createdBy: row.created_by,
    ...(row.external_reference
      ? { externalReference: row.external_reference }
      : {}),
  };
}

function getConstraintName(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "constraint" in error &&
    typeof error.constraint === "string"
  ) {
    return error.constraint;
  }

  return undefined;
}

function getDatabaseErrorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }

  return undefined;
}

export class PostgreSQLAgencyAuditAnchorStorage
  implements AuditAnchorStorage
{
  constructor(
    private readonly database: PostgreSQLClient
  ) {}

  async insert(anchor: AgencyAuditAnchor): Promise<void> {
    const sql = `
      INSERT INTO agency_audit_anchors (
        id,
        sequence,
        event_id,
        chain_head_hash,
        previous_anchor_hash,
        anchor_hash,
        created_at,
        created_by,
        external_reference
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    `;

    const parameters = [
      anchor.id,
      anchor.sequence,
      anchor.eventId,
      anchor.chainHeadHash,
      anchor.previousAnchorHash,
      anchor.anchorHash,
      anchor.createdAt,
      anchor.createdBy,
      anchor.externalReference ?? null,
    ];

    try {
      await this.database.query(sql, parameters);
    } catch (error) {
      if (getDatabaseErrorCode(error) === "23505") {
        const constraint = getConstraintName(error);

        if (
          constraint ===
          "agency_audit_anchor_sequence_unique"
        ) {
          throw new DuplicateAuditAnchorSequenceError(
            anchor.sequence
          );
        }

        if (
          constraint === "agency_audit_anchors_pkey"
        ) {
          throw new DuplicateAuditAnchorError(anchor.id);
        }

        if (
          constraint === "agency_audit_anchor_event_unique"
        ) {
          throw new AuditAnchorStorageError(
            "Audit event already has a checkpoint"
          );
        }
      }

      if (error instanceof AuditAnchorStorageError) {
        throw error;
      }

      throw new AuditAnchorStorageError();
    }
  }

  async findOneById(
    id: string
  ): Promise<AgencyAuditAnchor | null> {
    const sql = `
      SELECT *
      FROM agency_audit_anchors
      WHERE id = $1
      LIMIT 1
    `;

    try {
      const result =
        await this.database.query<AgencyAuditAnchorRow>(
          sql,
          [id]
        );

      return result.rows.length
        ? mapDatabaseRow(result.rows[0])
        : null;
    } catch {
      throw new AuditAnchorStorageError();
    }
  }

  async findOneBySequence(
    sequence: number
  ): Promise<AgencyAuditAnchor | null> {
    const sql = `
      SELECT *
      FROM agency_audit_anchors
      WHERE sequence = $1
      LIMIT 1
    `;

    try {
      const result =
        await this.database.query<AgencyAuditAnchorRow>(
          sql,
          [sequence]
        );

      return result.rows.length
        ? mapDatabaseRow(result.rows[0])
        : null;
    } catch {
      throw new AuditAnchorStorageError();
    }
  }

  async findLatest(): Promise<AgencyAuditAnchor | null> {
    const sql = `
      SELECT *
      FROM agency_audit_anchors
      ORDER BY sequence DESC
      LIMIT 1
    `;

    try {
      const result =
        await this.database.query<AgencyAuditAnchorRow>(sql);

      return result.rows.length
        ? mapDatabaseRow(result.rows[0])
        : null;
    } catch {
      throw new AuditAnchorStorageError();
    }
  }

  async findAllOrdered(): Promise<AgencyAuditAnchor[]> {
    const sql = `
      SELECT *
      FROM agency_audit_anchors
      ORDER BY sequence ASC
    `;

    try {
      const result =
        await this.database.query<AgencyAuditAnchorRow>(sql);

      return result.rows.map(mapDatabaseRow);
    } catch {
      throw new AuditAnchorStorageError();
    }
  }
}
