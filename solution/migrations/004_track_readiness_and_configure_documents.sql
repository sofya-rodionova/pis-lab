ALTER TABLE correction_request
    ADD COLUMN documents_ready_on date,
    ADD CHECK (documents_ready_on IS NULL OR responded_at IS NOT NULL);

ALTER TABLE attachment DROP CONSTRAINT attachment_document_type_check;
