CREATE TABLE account (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    phone text NOT NULL UNIQUE,
    role text NOT NULL CHECK (role IN ('applicant', 'officer'))
);

CREATE TABLE app_session (
    token_hash char(64) PRIMARY KEY,
    account_id integer NOT NULL REFERENCES account (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX app_session_expiry_idx ON app_session (expires_at);

CREATE TABLE questionnaire (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    applicant_id integer NOT NULL REFERENCES account (id),
    planned_stay_months integer NOT NULL CHECK (planned_stay_months >= 0),
    has_residence_permit boolean NOT NULL,
    application_basis text,
    basis_since date
);

CREATE TABLE request (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    applicant_id integer NOT NULL REFERENCES account (id),
    request_type text NOT NULL CHECK (request_type IN ('application', 'annual_notice')),
    created_at timestamptz NOT NULL DEFAULT now(),
    submitted_at timestamptz
);
CREATE INDEX request_applicant_idx ON request (applicant_id, id);

CREATE TABLE application (
    request_id integer PRIMARY KEY REFERENCES request (id),
    questionnaire_id integer NOT NULL UNIQUE REFERENCES questionnaire (id),
    documents_ready_on date
);

CREATE TABLE residence_permit (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    holder_id integer NOT NULL REFERENCES account (id),
    application_id integer UNIQUE REFERENCES application (request_id),
    number text NOT NULL,
    issued_on date NOT NULL,
    UNIQUE (holder_id, number, issued_on)
);

CREATE TABLE annual_notice (
    request_id integer PRIMARY KEY REFERENCES request (id),
    residence_permit_id integer NOT NULL REFERENCES residence_permit (id),
    period_start date NOT NULL,
    period_end date NOT NULL CHECK (period_end > period_start),
    residence_address text NOT NULL,
    income_amount numeric(14, 2) NOT NULL CHECK (income_amount >= 0),
    UNIQUE (residence_permit_id, period_end)
);

CREATE TABLE correction_request (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id integer NOT NULL REFERENCES request (id),
    officer_id integer NOT NULL REFERENCES account (id),
    instructions text NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT now(),
    responded_at timestamptz,
    UNIQUE (id, request_id)
);
CREATE UNIQUE INDEX one_open_correction_idx
    ON correction_request (request_id) WHERE responded_at IS NULL;

CREATE TABLE attachment (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id integer NOT NULL REFERENCES request (id),
    correction_request_id integer,
    document_type text NOT NULL CHECK (
        document_type IN ('income', 'residence', 'medical', 'language', 'additional')
    ),
    file_name text NOT NULL,
    file_content bytea NOT NULL,
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (correction_request_id, request_id) REFERENCES correction_request (id, request_id)
);
CREATE INDEX attachment_request_idx ON attachment (request_id, id);

CREATE TABLE review_result (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id integer NOT NULL UNIQUE REFERENCES request (id),
    officer_id integer NOT NULL REFERENCES account (id),
    outcome text NOT NULL CHECK (outcome IN ('approved', 'refused', 'accepted')),
    refusal_reason text CHECK (outcome <> 'refused' OR nullif(btrim(refusal_reason), '') IS NOT NULL),
    published_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE status_event (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    request_id integer NOT NULL REFERENCES request (id),
    changed_by_id integer NOT NULL REFERENCES account (id),
    status text NOT NULL CHECK (
        status IN ('in_review', 'needs_correction', 'approved', 'refused', 'issued', 'accepted')
    ),
    changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX status_event_request_idx ON status_event (request_id, id DESC);

CREATE FUNCTION check_related_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    request_owner integer;
    related_owner integer;
    kind text;
BEGIN
    IF TG_TABLE_NAME = 'application' THEN
        SELECT applicant_id, request_type INTO request_owner, kind FROM request WHERE id = NEW.request_id;
        SELECT applicant_id INTO related_owner FROM questionnaire WHERE id = NEW.questionnaire_id;
        IF kind IS DISTINCT FROM 'application' THEN
            RAISE EXCEPTION 'Invalid application request type' USING ERRCODE = '23514';
        END IF;
    ELSIF TG_TABLE_NAME = 'annual_notice' THEN
        SELECT applicant_id, request_type INTO request_owner, kind FROM request WHERE id = NEW.request_id;
        SELECT holder_id INTO related_owner FROM residence_permit WHERE id = NEW.residence_permit_id;
        IF kind IS DISTINCT FROM 'annual_notice' THEN
            RAISE EXCEPTION 'Invalid notice request type' USING ERRCODE = '23514';
        END IF;
    ELSIF NEW.application_id IS NOT NULL THEN
        SELECT applicant_id INTO request_owner FROM request WHERE id = NEW.application_id;
        related_owner := NEW.holder_id;
    ELSE
        RETURN NEW;
    END IF;
    IF request_owner IS DISTINCT FROM related_owner THEN
        RAISE EXCEPTION 'Related records must have the same applicant' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER application_owner_check BEFORE INSERT OR UPDATE ON application
    FOR EACH ROW EXECUTE FUNCTION check_related_owner();
CREATE TRIGGER permit_owner_check BEFORE INSERT OR UPDATE ON residence_permit
    FOR EACH ROW EXECUTE FUNCTION check_related_owner();
CREATE TRIGGER notice_owner_check BEFORE INSERT OR UPDATE ON annual_notice
    FOR EACH ROW EXECUTE FUNCTION check_related_owner();
