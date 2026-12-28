import { createHash, randomBytes } from 'node:crypto';
import { rules } from './config.js';
import { inTransaction, one, pool } from './db.js';
import { localDate, today } from './dates.js';
import {
    Account, AnnualNotice, Attachment, CorrectionRequest, Questionnaire,
    ResidencePermit, ResidencePermitApplication, ReviewResult
} from './domain.js';
import { AccountRepository, ApplicationRepository, RequestRepository } from './repositories.js';
import { id, InputError, pastDate, readAttachment, requiredText } from './validation.js';

export const sessionSeconds = 12 * 60 * 60;

function hashToken(token) {
    return createHash('sha256').update(token).digest('hex');
}

function normalizePhone(phone) {
    if (typeof phone !== 'string' || !/^[+\d\s()-]+$/.test(phone) || phone.length > 35) {
        throw new InputError('Укажите телефон с кодом страны.');
    }
    let digits = phone.replace(/\D/g, '');
    if (!phone.startsWith('+') && digits.length === 11 && digits.startsWith('8')) digits = '7' + digits.slice(1);
    if (!/^\d{10,15}$/.test(digits)) throw new InputError('Укажите телефон с кодом страны.');
    return '+' + digits;
}

export class AuthService {
    constructor() {
        this.accounts = new AccountRepository(pool);
    }

    #verifySmsCode(smsCode) {
        return smsCode === '123456';
    }

    async register(phone, smsCode) {
        if (!this.#verifySmsCode(smsCode)) throw new InputError('Неверный код подтверждения.', 401);
        const account = await this.accounts.save(new Account({ phone: normalizePhone(phone), role: 'applicant' }));
        if (!account) throw new InputError('Этот номер уже зарегистрирован. Выполните вход.', 409);
        return account;
    }

    async login(phone, smsCode) {
        if (!this.#verifySmsCode(smsCode)) throw new InputError('Неверный код подтверждения.', 401);
        const account = await this.accounts.findByPhone(normalizePhone(phone));
        if (!account) throw new InputError('Этот номер ещё не зарегистрирован.', 401);
        return account;
    }

    async createSession(account) {
        const token = randomBytes(32).toString('hex');
        await pool.query('DELETE FROM app_session WHERE expires_at <= now()');
        await pool.query(`
            INSERT INTO app_session (token_hash, account_id, expires_at)
            VALUES ($1, $2, now() + $3 * interval '1 second')
        `, [hashToken(token), account.id, sessionSeconds]);
        return token;
    }

    async getSession(token) {
        if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
        const account = await one(pool, `
            SELECT a.id, a.phone, a.role FROM app_session s JOIN account a ON a.id = s.account_id
            WHERE s.token_hash = $1 AND s.expires_at > now()
        `, [hashToken(token)]);
        return account ? new Account(account) : null;
    }

    async endSession(token) {
        if (token) await pool.query('DELETE FROM app_session WHERE token_hash = $1', [hashToken(token)]);
    }
}

export class ApplicationService {
    async prepareChecklist(applicantId, input) {
        const questionnaire = Questionnaire.fromInput(applicantId, input);
        await new ApplicationRepository(pool).saveQuestionnaire(questionnaire);
        return {
            questionnaireId: questionnaire.id,
            applicable: questionnaire.isApplicationRouteApplicable(),
            requiredDocuments: questionnaire.requiredDocuments(),
            preparationDeadline: questionnaire.isApplicationRouteApplicable() ? questionnaire.preparationDeadline() : null
        };
    }

    openDraft(applicantId, questionnaireId) {
        return inTransaction(async client => {
            const repository = new ApplicationRepository(client);
            const questionnaire = await repository.findQuestionnaire(id(questionnaireId), applicantId);
            if (!questionnaire) throw new InputError('Анкета не найдена.', 404);
            if (!questionnaire.isApplicationRouteApplicable()) throw new InputError('По этой анкете маршрут подачи заявления недоступен.');
            if (questionnaire.requestId) {
                const request = await repository.requests.findForApplicant(questionnaire.requestId, applicantId);
                return { request, created: false };
            }
            const request = await repository.saveDraft(new ResidencePermitApplication({
                applicantId, questionnaire, requestType: 'application', documentsReadyOn: null, submittedAt: null
            }));
            return { request, created: true };
        });
    }

    attachDocument(applicantId, requestId, file) {
        const attachment = new Attachment(readAttachment(file));
        return inTransaction(async client => {
            const repository = new ApplicationRepository(client);
            const draft = await repository.findDraft(requestId, applicantId);
            if (!draft) throw new InputError('Доступный черновик заявления не найден.', 404);
            draft.addAttachment(attachment);
            await repository.saveDraft(draft);
            return attachment;
        });
    }

    submit(applicantId, requestId, readyOn) {
        return inTransaction(async client => {
            const repository = new ApplicationRepository(client);
            const draft = await repository.findDraft(requestId, applicantId);
            if (!draft) throw new InputError('Доступный черновик заявления не найден.', 404);
            const errors = draft.validateForSubmission(readyOn);
            if (errors.invalidFields.length || errors.missingDocuments.length) return { ok: false, ...errors };
            const statusEvent = draft.prepareSubmission(readyOn, new Date());
            const number = await repository.saveSubmission(draft, statusEvent);
            return { ok: true, requestId: number, status: statusEvent.status };
        });
    }
}

async function loadNoticeData(request, input, repository) {
    let permit;
    if (input.permitId) {
        permit = await repository.findPermit(id(input.permitId), request.applicantId);
    } else {
        const candidate = new ResidencePermit({
            holderId: request.applicantId,
            number: requiredText(input.number, 'Номер ВНЖ', 80),
            issuedOn: pastDate(input.issuedOn, 'Дата выдачи ВНЖ', today())
        });
        permit = await repository.savePermit(candidate);
    }
    if (!permit) throw new InputError('ВНЖ заявителя не найден.', 404);
    request.setReportingPeriod(permit, Number(input.year));
    request.residenceAddress = requiredText(input.residenceAddress, 'Адрес проживания', 500);
    request.incomeAmount = String(input.incomeAmount ?? '').trim().replace(',', '.');
    const errors = request.validateForSubmission();
    if (errors.invalidFields.length) throw new InputError(errors.invalidFields.join(' '));
}

export class RequestService {
    async getRequest(applicantId, requestId) {
        const request = await new RequestRepository(pool).findForApplicant(requestId, applicantId);
        if (!request) throw new InputError('Обращение не найдено.', 404);
        return request;
    }

    list(applicantId) {
        return new RequestRepository(pool).listForApplicant(applicantId);
    }

    listCompleted(applicantId) {
        return new RequestRepository(pool).findCompleted(applicantId);
    }

    listPermits(applicantId) {
        return new RequestRepository(pool).listPermits(applicantId);
    }

    async getResult(applicantId, requestId) {
        const request = await this.getRequest(applicantId, requestId);
        return { result: request.result, permit: request.requestType === 'application' ? request.permit : null };
    }

    async getStatusHistory(applicantId, requestId) {
        return (await this.getRequest(applicantId, requestId)).history;
    }

    submitAnnualNotice(applicantId, noticeData) {
        return inTransaction(async client => {
            const repository = new RequestRepository(client);
            const submittedAt = new Date();
            const notice = new AnnualNotice({ applicantId, requestType: 'annual_notice', submittedAt });
            await loadNoticeData(notice, noticeData, repository);
            notice.recordStatus('in_review', applicantId, submittedAt);
            return repository.save(notice);
        });
    }

    respondToCorrection(applicantId, requestId, changes, files = []) {
        if (!Array.isArray(files) || files.length > 3) throw new InputError('Добавьте до трёх файлов за один ответ.');
        return inTransaction(async client => {
            const repository = new RequestRepository(client);
            const request = await repository.findForApplicant(requestId, applicantId, true);
            if (!request) throw new InputError('Обращение не найдено.', 404);
            if (request.currentStatus() !== 'needs_correction') {
                throw new InputError('По этому обращению нет активного запроса на дополнение.', 409);
            }
            const correction = request.corrections.find(item => !item.respondedAt);
            const isApplication = request instanceof ResidencePermitApplication;
            let hasChanges;
            if (isApplication) {
                const previous = request.questionnaire;
                const updated = Questionnaire.fromInput(applicantId, changes);
                if (!updated.isApplicationRouteApplicable()) {
                    throw new InputError(`Для подачи заявления нужно планировать проживание в РФ дольше ${rules.stayThresholdMonths} мес. и ещё не иметь ВНЖ.`);
                }
                const readyOn = pastDate(changes.readyOn, 'Дата готовности комплекта', today());
                if (readyOn < updated.basisSince) {
                    throw new InputError('Комплект должен быть подготовлен после возникновения основания.');
                }
                const readinessChanged = readyOn !== request.documentsReadyOn;
                hasChanges = updated.plannedStayMonths !== previous.plannedStayMonths
                    || updated.hasResidencePermit !== previous.hasResidencePermit
                    || updated.applicationBasis !== previous.applicationBasis
                    || updated.basisSince !== previous.basisSince
                    || readinessChanged;
                if (readinessChanged) correction.documentsReadyOn = readyOn;
                updated.id = previous.id;
                request.questionnaire = updated;
                request.documentsReadyOn = readyOn;
            } else {
                const previous = { ...request };
                await loadNoticeData(request, changes, repository);
                hasChanges = request.permit.id !== previous.permit.id
                    || request.periodStart !== previous.periodStart
                    || request.periodEnd !== previous.periodEnd
                    || request.residenceAddress !== previous.residenceAddress
                    || Number(request.incomeAmount) !== Number(previous.incomeAmount);
            }
            if (!hasChanges && files.length === 0) {
                throw new InputError('Исправьте хотя бы одно поле или приложите дополнительный документ.');
            }
            for (const file of files) {
                const attachment = readAttachment(file);
                request.addAttachment(new Attachment({ ...attachment, correctionRequestId: correction.id }));
            }
            const respondedAt = new Date();
            if (isApplication) {
                await new ApplicationRepository(client).saveCorrectedApplication(request);
            }
            correction.markAnswered(respondedAt);
            request.recordStatus('in_review', applicantId, respondedAt);
            return repository.save(request);
        });
    }
}

export class ReviewService {
    listPending(officerId) {
        id(officerId);
        return new RequestRepository(pool).findPending();
    }

    listReviewed() {
        return new RequestRepository(pool).listReviewed();
    }

    async getRequest(requestId) {
        const request = await new RequestRepository(pool).findById(requestId);
        if (!request?.submittedAt) throw new InputError('Поступившее обращение не найдено.', 404);
        return request;
    }

    async decideApplication(officerId, requestId, outcome, reason) {
        if (!['approved', 'refused'].includes(outcome)) throw new InputError('Укажите решение по заявлению.');
        const refusalReason = outcome === 'refused' ? requiredText(reason, 'Причина отказа', 2000) : null;
        const updated = await this.#update(requestId, 'in_review', request => {
            if (!(request instanceof ResidencePermitApplication)) throw new InputError('Это обращение не является заявлением на ВНЖ.');
            if (outcome === 'approved' && !request.questionnaire.isApplicationRouteApplicable()) {
                throw new InputError(`Одобрение возможно при сроке проживания в РФ больше ${rules.stayThresholdMonths} мес. и отсутствии ВНЖ по анкете.`, 409);
            }
            const publishedAt = new Date();
            request.result = new ReviewResult({ officerId, outcome, refusalReason, publishedAt });
            request.recordStatus(outcome, officerId, publishedAt);
        });
        return updated.result;
    }

    async requestCorrection(officerId, requestId, instructions) {
        const text = requiredText(instructions, 'Что нужно исправить или приложить', 2000);
        const updated = await this.#update(requestId, 'in_review', request => {
            const requestedAt = new Date();
            request.corrections.push(new CorrectionRequest({ officerId, instructions: text, requestedAt }));
            request.recordStatus('needs_correction', officerId, requestedAt);
        });
        return updated.corrections.at(-1);
    }

    async recordIssuance(officerId, requestId, number, issuedOn) {
        const permitNumber = requiredText(number, 'Номер ВНЖ', 80);
        const issuanceDate = pastDate(issuedOn, 'Дата выдачи ВНЖ', today());
        const updated = await this.#update(requestId, 'approved', async (request, repository) => {
            if (!(request instanceof ResidencePermitApplication) || request.result?.outcome !== 'approved') {
                throw new InputError('Для фиксации выдачи требуется одобренное заявление.', 409);
            }
            if (issuanceDate < localDate(request.result.publishedAt)) {
                throw new InputError('Дата выдачи должна быть не раньше даты одобрения.');
            }
            request.permit = await repository.savePermit(new ResidencePermit({
                holderId: request.applicantId, applicationId: request.id, number: permitNumber, issuedOn: issuanceDate
            }));
            if (!request.permit) throw new InputError('Эти реквизиты ВНЖ уже связаны с другим заявлением.', 409);
            request.recordStatus('issued', officerId);
        });
        return updated.permit;
    }

    async acceptAnnualNotice(officerId, requestId) {
        const updated = await this.#update(requestId, 'in_review', request => {
            if (!(request instanceof AnnualNotice)) throw new InputError('Это обращение не является ежегодным уведомлением.');
            const errors = request.validateForSubmission();
            if (errors.invalidFields.length) throw new InputError(errors.invalidFields.join(' '), 409);
            const publishedAt = new Date();
            request.result = new ReviewResult({ officerId, outcome: 'accepted', refusalReason: null, publishedAt });
            request.recordStatus('accepted', officerId, publishedAt);
        });
        return updated.result;
    }

    #update(requestId, expectedStatus, update) {
        return inTransaction(async client => {
            const repository = new RequestRepository(client);
            const request = await repository.findById(requestId, true);
            if (!request?.submittedAt) throw new InputError('Поступившее обращение не найдено.', 404);
            if (request.currentStatus() !== expectedStatus) {
                throw new InputError('Действие недоступно при текущем статусе обращения.', 409);
            }
            await update(request, repository);
            return repository.save(request);
        });
    }
}
