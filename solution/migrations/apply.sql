SELECT pg_advisory_xact_lock(11062026);

CREATE TABLE IF NOT EXISTS schema_migration (
    version integer PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

SELECT NOT EXISTS (SELECT 1 FROM schema_migration WHERE version = 1) AS needs_schema \gset
\if :needs_schema
    \ir 001_schema.sql
    INSERT INTO schema_migration (version) VALUES (1);
\endif

SELECT NOT EXISTS (SELECT 1 FROM schema_migration WHERE version = 2) AS needs_officer \gset
\if :needs_officer
    \ir 002_demo_officer.sql
    INSERT INTO schema_migration (version) VALUES (2);
\endif

SELECT NOT EXISTS (SELECT 1 FROM schema_migration WHERE version = 3) AS needs_submission_date_fix \gset
\if :needs_submission_date_fix
    \ir 003_restore_submission_dates.sql
    INSERT INTO schema_migration (version) VALUES (3);
\endif

SELECT NOT EXISTS (SELECT 1 FROM schema_migration WHERE version = 4) AS needs_readiness_tracking \gset
\if :needs_readiness_tracking
    \ir 004_track_readiness_and_configure_documents.sql
    INSERT INTO schema_migration (version) VALUES (4);
\endif
