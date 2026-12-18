import { camelCase, one, rows } from './db.js';
import {
    Account, AnnualNotice, Attachment, CorrectionRequest, Questionnaire,
    ResidencePermit, ResidencePermitApplication, ReviewResult, StatusEvent, completedStatuses
} from './domain.js';

export class AccountRepository {
    constructor(db) {
        this.db = db;
    }

    async findByPhone(phone) {
        const row = await one(this.db, 'SELECT * FROM account WHERE phone = $1', [phone]);
        return row ? new Account(row) : null;
    }

    async save(account) {
        const row = await one(this.db, `
            INSERT INTO account (phone, role) VALUES ($1, $2)
            ON CONFLICT (phone) DO NOTHING RETURNING *
        `, [account.phone, account.role]);
        return row ? new Account(row) : null;
    }
}

const requestList = `
    SELECT r.id, r.applicant_id, a.phone, r.request_type, r.created_at, r.submitted_at, latest.status
    FROM request r
    JOIN account a ON a.id = r.applicant_id
    LEFT JOIN LATERAL (
        SELECT status FROM status_event WHERE request_id = r.id ORDER BY id DESC LIMIT 1
    ) latest ON true
`;

export class RequestRepository {
    constructor(db) {
        this.db = db;
    }

    listForApplicant(applicantId) {
        return rows(this.db, `${requestList} WHERE r.applicant_id = $1 ORDER BY r.id DESC`, [applicantId]);
    }

    findCompleted(applicantId) {
        return rows(this.db, `${requestList}
            WHERE r.applicant_id = $1 AND latest.status = ANY($2::text[])
            ORDER BY r.id DESC
        `, [applicantId, completedStatuses]);
    }

    findPending() {
        return rows(this.db, `${requestList}
            WHERE latest.status IN ('in_review', 'approved') ORDER BY r.id DESC
        `);
    }

    listReviewed() {
        return rows(this.db, `${requestList}
            WHERE r.submitted_at IS NOT NULL AND latest.status NOT IN ('in_review', 'approved')
            ORDER BY r.id DESC
        `);
    }

    async findById(requestId, lock = false) {
        const row = await one(this.db, `SELECT * FROM request WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [requestId]);
        return row ? this.loadDetails(row) : null;
    }

    async findForApplicant(requestId, applicantId, lock = false) {
        const row = await one(this.db, `
            SELECT * FROM request WHERE id = $1 AND applicant_id = $2${lock ? ' FOR UPDATE' : ''}
        `, [requestId, applicantId]);
        return row ? this.loadDetails(row) : null;
    }

    async loadDetails(row) {
        const account = await one(this.db, 'SELECT phone FROM account WHERE id = $1', [row.applicantId]);
        const result = await one(this.db, 'SELECT * FROM review_result WHERE request_id = $1', [row.id]);
        const attachments = await rows(this.db, `
            SELECT id, request_id, correction_request_id, document_type, file_name, uploaded_at
            FROM attachment WHERE request_id = $1 ORDER BY id
        `, [row.id]);
        const corrections = await rows(this.db, 'SELECT * FROM correction_request WHERE request_id = $1 ORDER BY id', [row.id]);
        const history = await rows(this.db, 'SELECT * FROM status_event WHERE request_id = $1 ORDER BY id', [row.id]);
        const details = {
            ...row,
            phone: account.phone,
            result: result ? new ReviewResult(result) : null,
            attachments: attachments.map(file => new Attachment(file)),
            corrections: corrections.map(item => new CorrectionRequest(item)),
            history: history.map(event => new StatusEvent(event))
        };
        if (row.requestType === 'application') {
            const application = await one(this.db, 'SELECT * FROM application WHERE request_id = $1', [row.id]);
            const questionnaire = await one(this.db, 'SELECT * FROM questionnaire WHERE id = $1', [application.questionnaireId]);
            const permit = await one(this.db, 'SELECT * FROM residence_permit WHERE application_id = $1', [row.id]);
            return new ResidencePermitApplication({
                ...details,
                ...application,
                questionnaire: new Questionnaire(questionnaire),
                permit: permit ? new ResidencePermit(permit) : null
            });
        }
        const notice = await one(this.db, 'SELECT * FROM annual_notice WHERE request_id = $1', [row.id]);
        const permit = await this.findPermit(notice.residencePermitId, row.applicantId);
        return new AnnualNotice({ ...details, ...notice, permit });
    }

    async findPermit(permitId, holderId) {
        const row = await one(this.db, 'SELECT * FROM residence_permit WHERE id = $1 AND holder_id = $2', [permitId, holderId]);
        return row ? new ResidencePermit(row) : null;
    }

    listPermits(holderId) {
        return rows(this.db, 'SELECT * FROM residence_permit WHERE holder_id = $1 ORDER BY issued_on DESC, id DESC', [holderId]);
    }

    async savePermit(permit) {
        const row = await one(this.db, `
            INSERT INTO residence_permit (holder_id, application_id, number, issued_on)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (holder_id, number, issued_on) DO UPDATE
            SET application_id = COALESCE(residence_permit.application_id, EXCLUDED.application_id)
            WHERE residence_permit.application_id IS NULL OR EXCLUDED.application_id IS NULL
                OR residence_permit.application_id = EXCLUDED.application_id
            RETURNING *
        `, [permit.holderId, permit.applicationId ?? null, permit.number, permit.issuedOn]);
        return row ? new ResidencePermit(row) : null;
    }

    async findFile(requestId, fileId) {
        return one(this.db, `
            SELECT file_name, file_content FROM attachment WHERE request_id = $1 AND id = $2
        `, [requestId, fileId]);
    }

    async save(request) {
        if (!request.id) {
            const inserted = await one(this.db, `
                INSERT INTO request (applicant_id, request_type, submitted_at)
                VALUES ($1, $2, $3) RETURNING id, created_at
            `, [request.applicantId, request.requestType, request.submittedAt ?? null]);
            Object.assign(request, inserted);
        }
        if (request instanceof AnnualNotice) {
            await this.db.query(`
                INSERT INTO annual_notice (request_id, residence_permit_id, period_start, period_end, residence_address, income_amount)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (request_id) DO UPDATE SET
                    residence_permit_id = EXCLUDED.residence_permit_id, period_start = EXCLUDED.period_start,
                    period_end = EXCLUDED.period_end, residence_address = EXCLUDED.residence_address,
                    income_amount = EXCLUDED.income_amount
            `, [request.id, request.permit.id, request.periodStart, request.periodEnd, request.residenceAddress, request.incomeAmount]);
        }
        if (request.result && !request.result.id) {
            const { officerId, outcome, refusalReason, publishedAt } = request.result;
            Object.assign(request.result, await one(this.db, `
                INSERT INTO review_result (request_id, officer_id, outcome, refusal_reason, published_at)
                VALUES ($1, $2, $3, $4, $5) RETURNING id
            `, [request.id, officerId, outcome, refusalReason, publishedAt]));
        }
        for (const correction of request.corrections) {
            await this.saveCorrection(request.id, correction);
        }
        for (const attachment of request.attachments.filter(file => !file.id)) {
            await this.saveAttachment(request.id, attachment);
        }
        for (const event of request.history.filter(item => !item.id)) {
            await this.saveStatus(request.id, event);
        }
        return request;
    }

    async saveCorrection(requestId, correction) {
        if (!correction.id) {
            Object.assign(correction, await one(this.db, `
                INSERT INTO correction_request (request_id, officer_id, instructions, requested_at)
                VALUES ($1, $2, $3, $4) RETURNING id
            `, [requestId, correction.officerId, correction.instructions, correction.requestedAt]));
        } else if (correction.respondedAt) {
            await this.db.query(`
                UPDATE correction_request SET responded_at = $1 WHERE id = $2 AND responded_at IS NULL
            `, [correction.respondedAt, correction.id]);
        }
    }

    async saveAttachment(requestId, attachment) {
        const inserted = await one(this.db, `
            INSERT INTO attachment (request_id, correction_request_id, document_type, file_name, file_content)
            VALUES ($1, $2, $3, $4, $5) RETURNING id, uploaded_at
        `, [requestId, attachment.correctionRequestId ?? null, attachment.documentType, attachment.fileName, attachment.fileContent]);
        Object.assign(attachment, inserted);
        delete attachment.fileContent;
    }

    async saveStatus(requestId, statusEvent) {
        const inserted = await one(this.db, `
            INSERT INTO status_event (request_id, changed_by_id, status, changed_at)
            VALUES ($1, $2, $3, $4) RETURNING id
        `, [requestId, statusEvent.changedById, statusEvent.status, statusEvent.changedAt]);
        Object.assign(statusEvent, { ...inserted, requestId });
    }
}

export class ApplicationRepository {
    constructor(db) {
        this.db = db;
        this.requests = new RequestRepository(db);
    }

    async saveQuestionnaire(questionnaire) {
        const { id, applicantId, plannedStayMonths, hasResidencePermit, applicationBasis, basisSince } = questionnaire;
        if (id) {
            await this.db.query(`
                UPDATE questionnaire SET planned_stay_months = $1, has_residence_permit = $2,
                    application_basis = $3, basis_since = $4 WHERE id = $5 AND applicant_id = $6
            `, [plannedStayMonths, hasResidencePermit, applicationBasis, basisSince, id, applicantId]);
        } else {
            const row = await one(this.db, `
                INSERT INTO questionnaire (applicant_id, planned_stay_months, has_residence_permit, application_basis, basis_since)
                VALUES ($1, $2, $3, $4, $5) RETURNING id
            `, [applicantId, plannedStayMonths, hasResidencePermit, applicationBasis, basisSince]);
            questionnaire.id = row.id;
        }
        return questionnaire;
    }

    async findQuestionnaire(questionnaireId, applicantId) {
        const found = await one(this.db, 'SELECT * FROM questionnaire WHERE id = $1 AND applicant_id = $2 FOR UPDATE', [
            questionnaireId, applicantId
        ]);
        if (!found) return null;
        const current = await one(this.db, 'SELECT request_id FROM application WHERE questionnaire_id = $1', [questionnaireId]);
        return new Questionnaire({ ...found, requestId: current?.requestId ?? null });
    }

    async findDraft(requestId, applicantId) {
        const request = await this.requests.findForApplicant(requestId, applicantId, true);
        return request instanceof ResidencePermitApplication && !request.submittedAt ? request : null;
    }

    async saveDraft(draft) {
        if (!draft.id) {
            const result = await this.db.query(`
                INSERT INTO request (applicant_id, request_type)
                VALUES ($1, 'application') RETURNING id, created_at
            `, [draft.applicantId]);
            Object.assign(draft, camelCase(result.rows[0]));
            await this.db.query(`
                INSERT INTO application (request_id, questionnaire_id) VALUES ($1, $2)
            `, [draft.id, draft.questionnaire.id]);
        }
        for (const file of draft.attachments.filter(file => !file.id)) {
            await this.requests.saveAttachment(draft.id, file);
        }
        return draft;
    }

    async saveSubmission(draft, statusEvent) {
        await this.db.query('UPDATE application SET documents_ready_on = $1 WHERE request_id = $2', [
            draft.documentsReadyOn, draft.id
        ]);
        await this.db.query('UPDATE request SET submitted_at = $1 WHERE id = $2', [draft.submittedAt, draft.id]);
        await this.requests.saveStatus(draft.id, statusEvent);
        return draft.id;
    }

    async saveCorrectedApplication(application) {
        await this.saveQuestionnaire(application.questionnaire);
        await this.db.query('UPDATE application SET documents_ready_on = $1 WHERE request_id = $2', [
            application.documentsReadyOn, application.id
        ]);
        await this.db.query('UPDATE request SET submitted_at = $1 WHERE id = $2', [
            application.submittedAt, application.id
        ]);
    }
}
