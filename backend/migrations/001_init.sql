CREATE TYPE user_role AS ENUM ('NHAN_VIEN', 'CBQL');
CREATE TYPE equipment_status AS ENUM ('HOAT_DONG', 'SU_CO');
CREATE TYPE equipment_scope AS ENUM ('DUNG_CHUNG', 'RIENG_DON_VI');
CREATE TYPE incident_status AS ENUM ('MOI_TIEP_NHAN', 'DANG_SUA', 'DONG');
CREATE TYPE incident_issue_type AS ENUM ('CO_KHI', 'DIEN_TU', 'PHAN_MEM', 'MANG_KET_NOI', 'KHAC');
CREATE TYPE incident_severity AS ENUM ('NHO', 'LON');
CREATE TYPE outbox_status AS ENUM ('PENDING', 'SENT', 'FAILED');
CREATE TYPE device_platform AS ENUM ('ANDROID', 'IOS');

CREATE TABLE departments (
  id   BIGSERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL UNIQUE CHECK (btrim(name) <> '')
);

CREATE TABLE users (
  id            BIGSERIAL PRIMARY KEY,
  employee_code VARCHAR(20)  NOT NULL UNIQUE,
  full_name     VARCHAR(200) NOT NULL CHECK (btrim(full_name) <> ''),
  phone         VARCHAR(15)  NOT NULL UNIQUE CHECK (phone ~ '^0[0-9]{9}$'),
  role          user_role    NOT NULL,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  username      VARCHAR(100) UNIQUE,
  password_hash VARCHAR(255),
  department_id BIGINT       NOT NULL REFERENCES departments (id),
  CONSTRAINT users_cbql_has_account
    CHECK (role <> 'CBQL' OR (username IS NOT NULL AND password_hash IS NOT NULL))
);

CREATE TABLE equipment (
  id                BIGSERIAL PRIMARY KEY,
  code              VARCHAR(50)  NOT NULL UNIQUE CHECK (btrim(code) <> ''),
  qr_code_uuid      UUID         NOT NULL UNIQUE,
  qr_issued_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  name              VARCHAR(200) NOT NULL CHECK (btrim(name) <> ''),
  type              VARCHAR(50)  NOT NULL,
  manufacturer      VARCHAR(100),
  model             VARCHAR(100),
  serial_number     VARCHAR(100),
  country_of_origin VARCHAR(100) NOT NULL CHECK (btrim(country_of_origin) <> ''),
  received_at       DATE         NOT NULL,
  acquisition_note  TEXT,
  location          VARCHAR(200) NOT NULL CHECK (btrim(location) <> ''),
  initial_status    equipment_status NOT NULL,
  status            equipment_status NOT NULL,
  scope             equipment_scope  NOT NULL,
  created_by        BIGINT       NOT NULL REFERENCES users (id),
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  department_id     BIGINT       NOT NULL REFERENCES departments (id),
  CONSTRAINT equipment_type_allowed CHECK (type IN
    ('Máy tính', 'Máy in', 'Máy photocopy', 'Điện thoại', 'Điều hòa', 'Đèn điện', 'Khác'))
);

CREATE TABLE incidents (
  id                 BIGSERIAL PRIMARY KEY,
  code               VARCHAR(16) NOT NULL UNIQUE,
  request_id         UUID        NOT NULL UNIQUE,
  equipment_id       BIGINT      NOT NULL REFERENCES equipment (id),
  reported_by        BIGINT      NOT NULL REFERENCES users (id),
  issue_type         incident_issue_type NOT NULL,
  description        TEXT        NOT NULL CHECK (btrim(description) <> ''),
  detected_at        TIMESTAMPTZ NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  cause              TEXT,
  severity           incident_severity,
  handling_direction TEXT,
  handled_by         BIGINT REFERENCES users (id),
  performed_at       DATE,
  content            TEXT,
  performed_by       VARCHAR(150),
  result             TEXT,
  notified_at        TIMESTAMPTZ,
  status             incident_status NOT NULL DEFAULT 'MOI_TIEP_NHAN',
  CONSTRAINT incidents_detected_before_created CHECK (detected_at <= created_at),
  CONSTRAINT incidents_closed_is_complete CHECK (
    status <> 'DONG' OR (
      cause IS NOT NULL AND btrim(cause) <> '' AND
      severity IS NOT NULL AND
      handling_direction IS NOT NULL AND btrim(handling_direction) <> '' AND
      performed_at IS NOT NULL AND
      content IS NOT NULL AND btrim(content) <> '' AND
      performed_by IS NOT NULL AND btrim(performed_by) <> '' AND
      result IS NOT NULL AND btrim(result) <> ''
    )
  )
);

CREATE TABLE attachments (
  id          BIGSERIAL PRIMARY KEY,
  incident_id BIGINT       NOT NULL REFERENCES incidents (id),
  storage_key VARCHAR(255) NOT NULL,
  mime_type   VARCHAR(50)  NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size        BIGINT       NOT NULL CHECK (size > 0 AND size <= 5242880)
);

CREATE TABLE equipment_logs (
  id                  BIGSERIAL PRIMARY KEY,
  equipment_id        BIGINT       NOT NULL REFERENCES equipment (id),
  related_incident_id BIGINT       NOT NULL UNIQUE REFERENCES incidents (id),
  performed_at        DATE         NOT NULL,
  content             TEXT         NOT NULL,
  result              TEXT         NOT NULL,
  performed_by        VARCHAR(150) NOT NULL
);

CREATE TABLE notifications (
  id           BIGSERIAL PRIMARY KEY,
  event_id     UUID        NOT NULL,
  user_id      BIGINT      NOT NULL REFERENCES users (id),
  equipment_id BIGINT      NOT NULL REFERENCES equipment (id),
  content      TEXT        NOT NULL CHECK (btrim(content) <> ''),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  pushed_at    TIMESTAMPTZ,
  read_at      TIMESTAMPTZ,
  CONSTRAINT notifications_one_per_event UNIQUE (event_id, user_id)
);

CREATE TABLE device_tokens (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT          NOT NULL REFERENCES users (id),
  token      VARCHAR(255)    NOT NULL UNIQUE,
  platform   device_platform NOT NULL,
  updated_at TIMESTAMPTZ     NOT NULL DEFAULT now()
);

CREATE TABLE outbox_events (
  id              UUID          PRIMARY KEY,
  event_type      VARCHAR(100)  NOT NULL,
  payload         JSONB         NOT NULL,
  status          outbox_status NOT NULL DEFAULT 'PENDING',
  retries         INT           NOT NULL DEFAULT 0 CHECK (retries >= 0),
  next_attempt_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    BIGINT      NOT NULL REFERENCES users (id),
  action      VARCHAR(50) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id   BIGINT      NOT NULL,
  diff_json   JSONB,
  reason      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE FUNCTION forbid_audit_log_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs chỉ cho phép thêm mới, không được sửa hoặc xóa';
END;
$$;

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_audit_log_change();

CREATE INDEX idx_equipment_department ON equipment (department_id);
CREATE INDEX idx_incidents_equipment_status ON incidents (equipment_id, status);
CREATE INDEX idx_incidents_created_at ON incidents (created_at);
CREATE INDEX idx_equipment_logs_equipment_performed ON equipment_logs (equipment_id, performed_at);
CREATE INDEX idx_notifications_user_created ON notifications (user_id, created_at);
CREATE INDEX idx_outbox_pending ON outbox_events (next_attempt_at) WHERE status = 'PENDING';
CREATE INDEX idx_audit_logs_entity ON audit_logs (entity_type, entity_id);
CREATE INDEX idx_attachments_incident ON attachments (incident_id);
