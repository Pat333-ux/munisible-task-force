-- ============================================================
-- MUNISIBLE TASK FORCE
-- Agency Audit Anchor Migration
-- ============================================================
--
-- Purpose:
--   Persist cryptographic audit-chain checkpoints.
--
-- Security:
--   - Unique anchor identifiers
--   - Unique checkpoint sequence numbers
--   - Unique referenced audit events
--   - SHA-256 hash format validation
--   - Append-only checkpoint records
--
-- Database: PostgreSQL
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS agency_audit_anchors (
    id VARCHAR(128) PRIMARY KEY,

    sequence BIGINT NOT NULL,

    event_id VARCHAR(128) NOT NULL,

    chain_head_hash CHAR(64) NOT NULL,

    previous_anchor_hash CHAR(64) NOT NULL,

    anchor_hash CHAR(64) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL,

    created_by VARCHAR(128) NOT NULL,

    external_reference VARCHAR(512),

    CONSTRAINT agency_audit_anchor_sequence_positive
        CHECK (sequence > 0),

    CONSTRAINT agency_audit_anchor_id_nonempty
        CHECK (length(trim(id)) > 0),

    CONSTRAINT agency_audit_anchor_event_nonempty
        CHECK (length(trim(event_id)) > 0),

    CONSTRAINT agency_audit_anchor_creator_nonempty
        CHECK (length(trim(created_by)) > 0),

    CONSTRAINT agency_audit_anchor_chain_hash_valid
        CHECK (chain_head_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT agency_audit_anchor_previous_hash_valid
        CHECK (previous_anchor_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT agency_audit_anchor_hash_valid
        CHECK (anchor_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT agency_audit_anchor_sequence_unique
        UNIQUE (sequence),

    CONSTRAINT agency_audit_anchor_event_unique
        UNIQUE (event_id)
);

-- Historical checkpoint retrieval.
CREATE INDEX IF NOT EXISTS idx_agency_audit_anchors_created_at
    ON agency_audit_anchors (created_at DESC);

-- Efficient sequence-based history retrieval.
CREATE INDEX IF NOT EXISTS idx_agency_audit_anchors_sequence
    ON agency_audit_anchors (sequence DESC);

-- Efficient audit event correlation.
CREATE INDEX IF NOT EXISTS idx_agency_audit_anchors_event_id
    ON agency_audit_anchors (event_id);

-- ============================================================
-- APPEND-ONLY PROTECTION
-- ============================================================

CREATE OR REPLACE FUNCTION prevent_agency_audit_anchor_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'Agency audit anchors are append-only records';

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS
    agency_audit_anchor_prevent_update
ON agency_audit_anchors;

CREATE TRIGGER agency_audit_anchor_prevent_update
BEFORE UPDATE OR DELETE
ON agency_audit_anchors
FOR EACH ROW
EXECUTE FUNCTION prevent_agency_audit_anchor_mutation();

-- ============================================================
-- DATABASE COMMENTS
-- ============================================================

COMMENT ON TABLE agency_audit_anchors IS
    'Append-only cryptographic checkpoints for the agency audit chain.';

COMMENT ON COLUMN agency_audit_anchors.sequence IS
    'Unique audit-chain sequence number represented by this checkpoint.';

COMMENT ON COLUMN agency_audit_anchors.chain_head_hash IS
    'SHA-256 hash of the audit-chain head represented by this checkpoint.';

COMMENT ON COLUMN agency_audit_anchors.previous_anchor_hash IS
    'Hash linking this checkpoint to the preceding checkpoint.';

COMMENT ON COLUMN agency_audit_anchors.anchor_hash IS
    'SHA-256 digest of the checkpoint metadata.';

COMMENT ON COLUMN agency_audit_anchors.external_reference IS
    'Optional reference to an independently published checkpoint.';

COMMIT;
