import { rules } from './config.js';
import { addDays, addWorkingDays, anniversary, localDate, today } from './dates.js';
import { InputError, isDate, pastDate, requiredText } from './validation.js';

export const documentTypes = ['income', 'residence', 'medical', 'language'];
export const completedStatuses = ['issued', 'refused', 'accepted'];

export class Account {
    constructor({ id, phone, role }) {
        Object.assign(this, { id, phone, role });
    }

    hasRole(role) {
        return this.role === role;
    }
}

export class Questionnaire {
    constructor(data) {
        Object.assign(this, data);
    }

    static fromInput(applicantId, input) {
        const { plannedStayMonths, hasResidencePermit } = input;
        if (!Number.isInteger(plannedStayMonths) || plannedStayMonths < 0 || plannedStayMonths > 1200
            || typeof hasResidencePermit !== 'boolean') {
            throw new InputError('Укажите срок проживания в месяцах и наличие ВНЖ.');
        }
        const questionnaire = new Questionnaire({
            applicantId, plannedStayMonths, hasResidencePermit,
            applicationBasis: input.applicationBasis || null,
            basisSince: input.basisSince || null
        });
        if (questionnaire.isApplicationRouteApplicable() || questionnaire.applicationBasis) {
            questionnaire.applicationBasis = requiredText(input.applicationBasis, 'Основание обращения', 1000);
        }
        if (questionnaire.isApplicationRouteApplicable() || questionnaire.basisSince) {
            questionnaire.basisSince = pastDate(input.basisSince, 'Дата возникновения основания', today());
        }
        return questionnaire;
    }

    isApplicationRouteApplicable() {
        return this.plannedStayMonths > rules.stayThresholdMonths && !this.hasResidencePermit;
    }

    requiredDocuments() {
        return this.isApplicationRouteApplicable() ? [...documentTypes] : [];
    }

    preparationDeadline() {
        return this.basisSince ? addDays(this.basisSince, rules.preparationDays) : null;
    }
}

export class ServiceRequest {
    constructor(data) {
        Object.assign(this, {
            attachments: [], corrections: [], history: [], result: null, permit: null, ...data
        });
    }

    currentStatus() {
        return this.history.at(-1)?.status ?? null;
    }

    recordStatus(status, actorId, changedAt = new Date()) {
        const event = new StatusEvent({ requestId: this.id, changedById: actorId, status, changedAt });
        this.history.push(event);
        return event;
    }

    addAttachment(attachment) {
        this.attachments.push(attachment);
    }
}

export class ResidencePermitApplication extends ServiceRequest {
    validateForSubmission(readyOn) {
        const invalidFields = [];
        if (!this.questionnaire?.applicationBasis || !this.questionnaire?.basisSince
            || !this.questionnaire.isApplicationRouteApplicable()) {
            invalidFields.push('Проверьте основание, дату возникновения основания и применимость маршрута по анкете.');
        }
        if (!isDate(readyOn) || readyOn > today() || readyOn < this.questionnaire?.basisSince) {
            invalidFields.push('Укажите дату готовности комплекта между датой возникновения основания и сегодняшним днём.');
        }
        const attached = new Set(this.attachments.map(file => file.documentType));
        const missingDocuments = documentTypes.filter(type => !attached.has(type));
        return { invalidFields, missingDocuments };
    }

    prepareSubmission(readyOn, submittedAt) {
        this.documentsReadyOn = readyOn;
        this.submittedAt = submittedAt;
        return this.recordStatus('in_review', this.applicantId, submittedAt);
    }

    submissionDeadline() {
        return this.documentsReadyOn ? addWorkingDays(this.documentsReadyOn, rules.submissionWorkingDays) : null;
    }
}

export class ResidencePermit {
    constructor(data) {
        Object.assign(this, data);
    }
}

export class AnnualNotice extends ServiceRequest {
    validateForSubmission() {
        const invalidFields = [];
        const submissionDate = this.submittedAt ? localDate(this.submittedAt) : today();
        if (!isDate(this.periodStart) || !isDate(this.periodEnd)
            || this.periodEnd <= this.periodStart || this.periodEnd > submissionDate) {
            invalidFields.push('Выберите год проживания по ВНЖ, завершившийся к дате подачи уведомления.');
        }
        if (!this.residenceAddress) invalidFields.push('Укажите актуальный адрес проживания.');
        if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(this.incomeAmount)) invalidFields.push('Укажите доход за период.');
        return { invalidFields, missingDocuments: [] };
    }

    setReportingPeriod(permit, year) {
        if (!Number.isInteger(year) || year < 1 || year > 100) {
            throw new InputError('Укажите номер года проживания по ВНЖ от 1 до 100.');
        }
        this.permit = permit;
        this.periodStart = anniversary(permit.issuedOn, year - 1);
        this.periodEnd = anniversary(permit.issuedOn, year);
    }

    confirmationDeadline() {
        return this.periodEnd ? addDays(this.periodEnd, rules.confirmationDays) : null;
    }
}

export class Attachment {
    constructor(data) {
        Object.assign(this, data);
    }
}

export class CorrectionRequest {
    constructor(data) {
        Object.assign(this, data);
    }

    markAnswered(respondedAt) {
        this.respondedAt = respondedAt;
    }
}

export class ReviewResult {
    constructor(data) {
        Object.assign(this, data);
    }
}

export class StatusEvent {
    constructor(data) {
        Object.assign(this, data);
    }
}
