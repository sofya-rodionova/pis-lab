import { fileURLToPath } from 'node:url';
import express from 'express';
import { documentLabels, rules } from './config.js';
import { pool } from './db.js';
import { localDate, today } from './dates.js';
import { ResidencePermitApplication } from './domain.js';
import { RequestRepository } from './repositories.js';
import { ApplicationService, AuthService, RequestService, ReviewService, sessionSeconds } from './services.js';
import { id, InputError } from './validation.js';

const app = express();
const applicationService = new ApplicationService();
const authService = new AuthService();
const requestService = new RequestService();
const reviewService = new ReviewService();
const cookieName = 'pis_session';
const cookieSettings = { httpOnly: true, sameSite: 'strict', path: '/' };
const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));

class ApplicationController {
    constructor(account) {
        this.account = account;
    }

    submit(requestId, readyOn) {
        return applicationService.submit(this.account.id, requestId, readyOn);
    }
}

function requestView(request) {
    const application = request instanceof ResidencePermitApplication;
    const latestResponse = request.corrections.findLast(item => item.respondedAt);
    const submissionDate = request.submittedAt ? localDate(request.submittedAt) : null;
    const correctionDate = latestResponse ? localDate(latestResponse.respondedAt) : null;
    const preparationDeadline = application ? request.questionnaire.preparationDeadline() : null;
    const submissionDeadline = application ? request.submissionDeadline() : request.confirmationDeadline();
    const readyOn = application ? request.documentsReadyOn : null;
    const revisedPreparation = Boolean(readyOn && submissionDate && readyOn > submissionDate);
    let readinessCorrectionDate = null;
    if (revisedPreparation) {
        const readinessResponse = request.corrections.findLast(item => item.documentsReadyOn === readyOn && item.respondedAt);
        if (readinessResponse) {
            readinessCorrectionDate = localDate(readinessResponse.respondedAt);
        } else {
            // Старые записи не содержат даты готовности по ответам. Используем дату, только если подходит один ответ.
            const possibleDates = request.corrections.filter(item => item.respondedAt)
                .map(item => localDate(item.respondedAt)).filter(date => date >= readyOn);
            if (possibleDates.length === 1) readinessCorrectionDate = possibleDates[0];
        }
    }
    const relevantDate = revisedPreparation ? readinessCorrectionDate : submissionDate;
    return {
        ...request,
        status: request.currentStatus(),
        preparationDeadline,
        submissionDeadline,
        submissionDate,
        correctionDate,
        readinessCorrectionDate,
        revisedPreparation,
        latePreparation: Boolean(readyOn && preparationDeadline && readyOn > preparationDeadline),
        lateSubmission: revisedPreparation && !relevantDate ? null : Boolean(relevantDate && submissionDeadline && relevantDate > submissionDeadline)
    };
}

function sessionToken(request) {
    return request.headers.cookie?.split(';').map(value => value.trim())
        .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

function requireRole(role) {
    return (request, _response, next) => {
        if (!request.account) throw new InputError('Войдите в личный кабинет.', 401);
        if (role && !request.account.hasRole(role)) throw new InputError('Действие недоступно для вашей роли.', 403);
        next();
    };
}

const applicantOnly = requireRole('applicant');
const officerOnly = requireRole('officer');
const signedIn = requireRole();

app.disable('x-powered-by');
app.use((request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('Referrer-Policy', 'same-origin');
    response.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    next();
});
app.use('/api', express.json({ limit: '13mb' }), async (request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (['POST', 'DELETE'].includes(request.method) && request.get('origin') && request.get('origin') !== `${request.protocol}://${request.get('host')}`) {
        throw new InputError('Запрос должен быть отправлен из открытого кабинета.', 403);
    }
    request.account = await authService.getSession(sessionToken(request));
    request.body ??= {};
    next();
});

app.get('/api/me', (request, response) => response.json({ account: request.account, today: today(), rules, documentLabels }));

async function startSession(request, response, account) {
    await authService.endSession(sessionToken(request));
    const token = await authService.createSession(account);
    response.cookie(cookieName, token, { ...cookieSettings, maxAge: sessionSeconds * 1000 });
    response.status(201).json({ account, today: today(), rules });
}

app.post('/api/accounts', async (request, response) => {
    const account = await authService.register(request.body.phone, request.body.smsCode);
    await startSession(request, response, account);
});
app.post('/api/sessions', async (request, response) => {
    const account = await authService.login(request.body.phone, request.body.smsCode);
    await startSession(request, response, account);
});
app.delete('/api/sessions/current', async (request, response) => {
    await authService.endSession(sessionToken(request));
    response.clearCookie(cookieName, cookieSettings).status(204).end();
});

app.post('/api/questionnaires', applicantOnly, async (request, response) => {
    response.status(201).json(await applicationService.prepareChecklist(request.account.id, request.body));
});
app.post('/api/applications', applicantOnly, async (request, response) => {
    const { request: draft, created } = await applicationService.openDraft(request.account.id, request.body.questionnaireId);
    response.status(created ? 201 : 200).json(requestView(draft));
});
app.post('/api/applications/:id/attachments', applicantOnly, async (request, response) => {
    response.status(201).json(await applicationService.attachDocument(request.account.id, id(request.params.id), request.body));
});
app.post('/api/applications/:id/submissions', applicantOnly, async (request, response) => {
    const controller = new ApplicationController(request.account);
    const result = await controller.submit(id(request.params.id), request.body.readyOn);
    response.status(result.ok ? 201 : 422).json(result);
});

app.get('/api/permits', applicantOnly, async (request, response) => {
    response.json(await requestService.listPermits(request.account.id));
});
app.post('/api/notices', applicantOnly, async (request, response) => {
    response.status(201).json(requestView(await requestService.submitAnnualNotice(request.account.id, request.body)));
});
app.get('/api/requests', signedIn, async (request, response) => {
    const isOfficer = request.account.hasRole('officer');
    const completed = request.query.view === 'completed';
    if (isOfficer) {
        response.json(completed ? await reviewService.listReviewed() : await reviewService.listPending(request.account.id));
    } else {
        response.json(completed ? await requestService.listCompleted(request.account.id) : await requestService.list(request.account.id));
    }
});
app.get('/api/requests/:id/result', applicantOnly, async (request, response) => {
    response.json(await requestService.getResult(request.account.id, id(request.params.id)));
});
app.get('/api/requests/:id/history', applicantOnly, async (request, response) => {
    response.json(await requestService.getStatusHistory(request.account.id, id(request.params.id)));
});

function authorizedRequest(account, requestId) {
    return account.hasRole('officer') ? reviewService.getRequest(requestId) : requestService.getRequest(account.id, requestId);
}

app.get('/api/requests/:id', signedIn, async (request, response) => {
    response.json(requestView(await authorizedRequest(request.account, id(request.params.id))));
});
app.get('/api/requests/:id/attachments/:fileId', signedIn, async (request, response) => {
    const requestId = id(request.params.id);
    await authorizedRequest(request.account, requestId);
    const file = await new RequestRepository(pool).findFile(requestId, id(request.params.fileId));
    if (!file) throw new InputError('Вложение не найдено.', 404);
    response.attachment(file.fileName.replace(/[\\/]/g, '_')).type('application/octet-stream').send(file.fileContent);
});
app.post('/api/requests/:id/correction', applicantOnly, async (request, response) => {
    const { changes, files } = request.body;
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new InputError('Заполните данные для дополнения.');
    const updated = await requestService.respondToCorrection(request.account.id, id(request.params.id), changes, files);
    response.json(requestView(updated));
});
app.post('/api/requests/:id/review', officerOnly, async (request, response) => {
    const officerId = request.account.id;
    const requestId = id(request.params.id);
    const { action, reason, instructions, number, issuedOn } = request.body;
    let result;
    switch (action) {
        case 'approved':
        case 'refused':
            result = await reviewService.decideApplication(officerId, requestId, action, reason);
            break;
        case 'correction':
            result = await reviewService.requestCorrection(officerId, requestId, instructions);
            break;
        case 'issued':
            result = await reviewService.recordIssuance(officerId, requestId, number, issuedOn);
            break;
        case 'accepted':
            result = await reviewService.acceptAnnualNotice(officerId, requestId);
            break;
        default:
            throw new InputError('Выберите действие по обращению.');
    }
    response.json(result);
});

app.use('/api', (_request, response) => response.status(404).json({ message: 'Запрос не найден.' }));
app.use(express.static(publicDirectory));
app.use((error, _request, response, _next) => {
    if (error instanceof InputError) {
        response.status(error.status).json({ message: error.message });
    } else if (error.type === 'entity.too.large') {
        response.status(413).json({ message: 'Общий размер файлов превышает лимит.' });
    } else if (error.type === 'entity.parse.failed') {
        response.status(400).json({ message: 'Проверьте данные формы.' });
    } else if (error.code === '23505') {
        response.status(409).json({ message: 'Такая запись уже существует. Проверьте период уведомления и реквизиты.' });
    } else {
        console.error('Ошибка обработки запроса:', error.message);
        response.status(500).json({ message: 'Не удалось обработать запрос. Проверьте подключение к базе данных.' });
    }
});

try {
    const applied = await pool.query('SELECT count(*)::int AS total FROM schema_migration WHERE version IN (1, 2, 3, 4)');
    if (applied.rows[0].total !== 4) throw new Error('Выполните scripts/Migrate.ps1 перед запуском.');
    const host = process.env.APP_HOST || '127.0.0.1';
    const port = Number(process.env.APP_PORT || 3000);
    const server = app.listen(port, host, () => console.log(`Портал доступен по адресу http://${host}:${port}`));
    server.on('error', error => {
        console.error('Не удалось запустить портал:', error.message);
        pool.end();
        process.exitCode = 1;
    });
    process.once('SIGINT', () => server.close(() => pool.end()));
} catch (error) {
    console.error('Не удалось подключиться к подготовленной базе:', error.message);
    await pool.end();
    process.exitCode = 1;
}
