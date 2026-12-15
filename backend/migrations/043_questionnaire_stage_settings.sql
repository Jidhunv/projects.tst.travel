-- Per-stage switch for mandatory filling of the opportunity stage questionnaire.
-- A stage with no row here is treated as ON (mandatory), so this table starts empty.
-- Also created at startup by ensureQuestionBank() (CREATE TABLE IF NOT EXISTS), so applying this is optional.

CREATE TABLE IF NOT EXISTS questionnaire_stage_settings (
  stage VARCHAR(40) PRIMARY KEY,
  mandatory BOOLEAN NOT NULL DEFAULT TRUE,
  "updatedById" UUID NULL REFERENCES users(id) ON DELETE SET NULL,
  "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
