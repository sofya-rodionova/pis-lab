import {
    badge, correctionHistory, date, documentLabels, escape, feedback, heading, noticeFields,
    questionnaireFields, requestFiles, requestHistory, requestList, requestResult, requestSummary, typeLabel
} from './views.js';

const main = document.querySelector('#content');
const navigation = document.querySelector('#navigation');
const layout = document.querySelector('#layout');
const accountBox = document.querySelector('#account');
const state = { account: null, today: '', flash: '', authMode: 'login', draftDates: new Map() };
let revision = 0;

async function api(path, body) {
    const options = body === undefined ? {} : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    };
    const response = await fetch('/api' + path, options);
    const data = await response.json();
    if (!response.ok) {
        if (response.status === 401 && !path.startsWith('/auth/') && state.account) {
            state.account = null;
            render();
        }
        throw Object.assign(new Error(data.message || 'Проверьте данные перед отправкой.'), { data });
    }
    return data;
}

function showError(container, error) {
    const fields = error.data?.invalidFields ?? [];
    const missing = (error.data?.missingDocuments ?? []).map(type => documentLabels[type] ?? type);
    container.hidden = false;
    container.innerHTML = `<p>${escape(error.message)}</p>
        ${fields.length ? `<ul>${fields.map(text => `<li>${escape(text)}</li>`).join('')}</ul>` : ''}
        ${missing.length ? `<p>Нужно приложить</p><ul>${missing.map(text => `<li>${escape(text)}</li>`).join('')}</ul>` : ''}`;
}

function bindForm(selector, handler) {
    const form = typeof selector === 'string' ? main.querySelector(selector) : selector;
    if (!form) return;
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const submit = form.querySelector('button[type="submit"]');
        const errors = form.querySelector('[data-feedback]');
        submit.disabled = true;
        errors.hidden = true;
        try {
            await handler(new FormData(form), form);
        } catch (error) {
            showError(errors, error);
        } finally {
            submit.disabled = false;
        }
    });
}

function go(route, flash = '') {
    state.flash = flash;
    if (location.hash === '#' + route) render();
    else location.hash = route;
}

function flashNotice() {
    if (!state.flash) return '';
    const message = state.flash;
    state.flash = '';
    return `<p class="notice success" role="status">${escape(message)}</p>`;
}

function chrome(route) {
    const account = state.account;
    layout.classList.toggle('guest', !account);
    navigation.hidden = !account;
    if (!account) {
        accountBox.replaceChildren();
        navigation.replaceChildren();
        return;
    }
    const officer = account.role === 'officer';
    const links = officer
        ? [['home', 'На рассмотрении'], ['completed', 'Обработанные обращения']]
        : [['home', 'Мои обращения'], ['application', 'Подать заявление'], ['notice', 'Подать уведомление'], ['completed', 'Оказанные услуги']];
    navigation.innerHTML = links.map(([href, label]) => `<a href="#${href}" ${route === href ? 'aria-current="page"' : ''}>${label}</a>`).join('');
    accountBox.innerHTML = `<div class="account-info"><span>${officer ? 'Сотрудник МВД' : 'Заявитель'}
        <small>${escape(account.phone)}</small></span><button type="button" class="logout">Выйти</button></div>`;
    accountBox.querySelector('button').addEventListener('click', async event => {
        event.currentTarget.disabled = true;
        try {
            await api('/auth/logout', {});
            state.account = null;
            state.authMode = 'login';
            state.draftDates.clear();
            go('home');
        } catch (error) {
            main.insertAdjacentHTML('afterbegin', `<p class="feedback" role="alert">${escape(error.message)}</p>`);
            accountBox.querySelector('button').disabled = false;
        }
    });
}

function renderAuth() {
    const login = state.authMode === 'login';
    main.innerHTML = `<div class="welcome">
        <section class="welcome-intro">
            <h1>Миграционные услуги в личном кабинете</h1>
            <p>Подайте заявление на вид на жительство или направьте ежегодное подтверждение проживания.</p>
            <ul>
                <li>Список документов по вашей анкете</li>
                <li>История статусов и результат обращения</li>
            </ul>
        </section>
        <section class="welcome-form stack">
            <div class="segments" aria-label="Действие с учётной записью">
                <button type="button" data-mode="login" aria-pressed="${login}">Вход</button>
                <button type="button" data-mode="register" aria-pressed="${!login}">Регистрация</button>
            </div>
            <h2>${login ? 'Вход в кабинет' : 'Регистрация заявителя'}</h2>
            <form class="form-grid" id="auth-form">
                <label class="field">Номер телефона
                    <input type="tel" name="phone" autocomplete="tel" placeholder="+7 900 000-00-00" required maxlength="35">
                </label>
                <label class="field">Код подтверждения
                    <input name="smsCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
                    <small>Учебный код из СМС: 123456</small>
                </label>
                ${feedback()}
                <button class="button" type="submit">${login ? 'Войти' : 'Зарегистрироваться'}</button>
            </form>
        </section>
    </div>`;
    for (const button of main.querySelectorAll('[data-mode]')) {
        button.addEventListener('click', () => {
            state.authMode = button.dataset.mode;
            renderAuth();
            main.querySelector('[name="phone"]').focus();
        });
    }
    bindForm('#auth-form', async data => {
        const session = await api('/auth/' + state.authMode, Object.fromEntries(data));
        Object.assign(state, session);
        go('home');
    });
}

function renderList(requests, completed) {
    const officer = state.account.role === 'officer';
    const title = officer ? (completed ? 'Обработанные обращения' : 'Очередь рассмотрения')
        : (completed ? 'Ранее оказанные услуги' : 'Мои обращения');
    const actions = !officer && !completed ? `<div class="columns">
        <section class="service-card">
            <h2>Вид на жительство</h2>
            <p>Заполните анкету, подготовьте документы и подайте заявление.</p>
            <a class="button" href="#application">Начать заявление</a>
        </section>
        <section class="service-card secondary">
            <h2>Подтверждение проживания</h2>
            <p>Направьте ежегодное уведомление по выданному ВНЖ.</p>
            <a class="button secondary" href="#notice">Новое уведомление</a>
        </section>
    </div>` : '';
    main.innerHTML = `<div class="stack">${heading(title)}${flashNotice()}${actions}
        <section class="panel stack">
            <h2>${officer ? (completed ? 'История обработки' : 'Поступившие заявления и уведомления') : (completed ? 'Завершённые обращения' : 'Список обращений')}</h2>
            ${requestList(requests, officer ? 'В этом списке пока нет обращений.' : 'Здесь появятся ваши обращения.', officer)}
        </section>
    </div>`;
}

function questionnaireData(data) {
    return {
        plannedStayMonths: Number(data.get('plannedStayMonths')),
        hasResidencePermit: data.get('hasResidencePermit') === 'true',
        applicationBasis: data.get('applicationBasis'),
        basisSince: data.get('basisSince')
    };
}

function renderQuestionnaire() {
    main.innerHTML = `<div class="stack">
        ${heading('Подготовка заявления на ВНЖ', 'Ответьте на вопросы, чтобы получить список документов.', '#home')}
        <section class="panel stack"><h2>Анкета заявителя</h2>
            <form class="form-grid cols" id="questionnaire-form">
                ${questionnaireFields(state.today)}
                ${feedback()}
                <div class="actions wide"><button class="button" type="submit">Получить список документов</button></div>
            </form>
        </section>
        <section class="panel stack" id="checklist-panel" hidden></section>
    </div>`;
    bindForm('#questionnaire-form', async data => {
        const checklist = await api('/questionnaires', questionnaireData(data));
        const panel = main.querySelector('#checklist-panel');
        panel.hidden = false;
        if (!checklist.applicable) {
            panel.innerHTML = '<h2>Результат анкеты</h2><p class="notice">Этот маршрут доступен, если вы планируете проживать в РФ более трёх лет и у вас ещё нет ВНЖ.</p>';
            return;
        }
        panel.innerHTML = `<h2>Документы для подачи</h2>
            <ul class="checklist">${checklist.requiredDocuments.map(type => `<li>${documentLabels[type]}</li>`).join('')}</ul>
            <p class="notice">Подготовьте комплект до ${date(checklist.preparationDeadline)}. Срок отсчитывается от даты возникновения основания.</p>
            <form id="open-draft" class="form-grid">${feedback()}
                <div class="actions"><button class="button" type="submit">Перейти к заявлению</button></div>
            </form>`;
        const form = main.querySelector('#questionnaire-form');
        form.addEventListener('input', () => { panel.hidden = true; }, { once: true });
        bindForm('#open-draft', async () => {
            const draft = await api('/applications', { questionnaireId: checklist.questionnaireId });
            go('request-' + draft.id);
        });
    });
}

function bindNoticeFields(form) {
    form.querySelector('[data-permit]').addEventListener('change', event => {
        const external = event.target.value === 'external';
        for (const field of form.querySelectorAll('[data-external]')) {
            field.hidden = !external;
            const input = field.querySelector('input');
            input.disabled = !external;
            input.required = external;
        }
    });
}

function noticeData(data) {
    const permitId = data.get('permitId');
    return {
        permitId: permitId === 'external' ? null : permitId,
        number: data.get('number'), issuedOn: data.get('issuedOn'), year: Number(data.get('year')),
        residenceAddress: data.get('residenceAddress'), incomeAmount: data.get('incomeAmount')
    };
}

function renderNotice(permits) {
    main.innerHTML = `<div class="stack">
        ${heading('Ежегодное уведомление', 'Укажите период подтверждения и актуальные сведения о проживании.', '#home')}
        <section class="panel stack"><h2>Данные уведомления</h2>
            <p class="notice">Уведомление подают в течение 60 календарных дней после каждой годовщины выдачи ВНЖ.</p>
            <form id="notice-form" class="form-grid cols">
                ${noticeFields(state.today, permits)}
                ${feedback()}
                <div class="actions wide"><button class="button" type="submit">Направить уведомление</button></div>
            </form>
        </section>
    </div>`;
    bindNoticeFields(main.querySelector('#notice-form'));
    bindForm('#notice-form', async data => {
        const request = await api('/notices', noticeData(data));
        go('request-' + request.id, 'Уведомление направлено на рассмотрение.');
    });
}

function readFile(file, documentType) {
    if (file.size > 3 * 1024 * 1024) throw new Error('Размер файла должен быть до 3 МБ.');
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Не удалось прочитать выбранный файл.'));
        reader.onload = () => resolve({ fileName: file.name, documentType, content: reader.result.split(',')[1] });
        reader.readAsDataURL(file);
    });
}

const allowedFiles = '.pdf,.png,.jpg,.jpeg';

class ApplicationForm {
    constructor(request) {
        this.requestId = request.id;
        this.readyOn = state.draftDates.get(request.id) || request.documentsReadyOn || '';
    }

    template() {
        return `<section class="panel stack"><h2>Подача заявления</h2>
            <form class="form-grid cols" id="attachment-form">
                <label class="field">Вид документа <select name="documentType">${Object.entries(documentLabels).map(([type, label]) =>
                    `<option value="${type}">${label}</option>`).join('')}</select></label>
                <label class="field">Файл <input type="file" name="file" accept="${allowedFiles}" required>
                    <small>PDF, PNG или JPEG до 3 МБ.</small></label>
                ${feedback()}
                <div class="actions wide"><button class="button secondary" type="submit">Прикрепить документ</button></div>
            </form>
            <form class="form-grid cols" id="submit-application-form">
                <label class="field wide">Дата готовности комплекта
                    <input name="readyOn" type="date" max="${state.today}" value="${escape(this.readyOn)}" required>
                    <small>Заявление подают в течение 10 рабочих дней со дня подготовки комплекта.</small>
                </label>
                ${feedback()}
                <div class="actions wide"><button class="button" type="submit">Подать заявление</button></div>
            </form>
        </section>`;
    }

    bind() {
        const readyOn = main.querySelector('[name="readyOn"]');
        readyOn.addEventListener('input', () => state.draftDates.set(this.requestId, readyOn.value));
        bindForm('#attachment-form', async data => {
            await api(`/applications/${this.requestId}/attachments`, await readFile(data.get('file'), data.get('documentType')));
            go('request-' + this.requestId, 'Документ прикреплён.');
        });
        bindForm('#submit-application-form', async data => {
            const result = await this.submit(this.requestId, data.get('readyOn'));
            this.showResult(result);
        });
    }

    submit(requestId, readyOn) {
        return api(`/applications/${requestId}/submit`, { readyOn });
    }

    showResult(result) {
        state.draftDates.delete(result.requestId);
        window.scrollTo(0, 0);
        go('request-' + result.requestId, `Заявление № ${result.requestId} принято к рассмотрению.`);
    }
}

function correctionForm(request, permits) {
    const application = request.requestType === 'application';
    return `<section class="panel stack"><h2>Дополнить обращение</h2>
        <form class="form-grid cols" id="correction-form">
            ${application ? questionnaireFields(state.today, request.questionnaire) + `
                <label class="field">Дата готовности комплекта
                    <input name="readyOn" type="date" max="${state.today}" value="${escape(request.documentsReadyOn)}" required>
                </label>` : noticeFields(state.today, permits, request)}
            <label class="field wide">Дополнительные документы
                <input type="file" name="files" accept="${allowedFiles}" multiple>
                <small>До трёх файлов, до 3 МБ каждый.</small>
            </label>
            ${feedback()}
            <div class="actions wide"><button class="button" type="submit">Отправить дополнение</button></div>
        </form>
    </section>`;
}

function reviewForm(request) {
    if (request.status === 'approved') {
        return `<section class="panel stack"><h2>Фиксация выдачи ВНЖ</h2>
            <form id="review-form" class="form-grid cols">
                <input type="hidden" name="action" value="issued">
                <label class="field">Номер ВНЖ <input name="number" maxlength="80" required></label>
                <label class="field">Дата выдачи <input name="issuedOn" type="date" max="${state.today}" required></label>
                ${feedback()}
                <div class="actions wide"><button class="button" type="submit">Зафиксировать выдачу</button></div>
            </form>
        </section>`;
    }
    const options = request.requestType === 'application'
        ? '<option value="approved">Одобрить заявление</option><option value="refused">Отказать</option>'
        : '<option value="accepted">Подтвердить приём уведомления</option>';
    return `<section class="panel stack"><h2>Решение сотрудника</h2>
        <form id="review-form" class="form-grid">
            <div class="field"><label for="review-action">Действие</label>
                <select id="review-action" name="action">${options}
                    <option value="correction">Запросить дополнение</option>
                </select>
            </div>
            <label class="field" data-action="refused" hidden>Причина отказа
                <textarea name="reason" maxlength="2000" disabled></textarea>
            </label>
            <label class="field" data-action="correction" hidden>Что нужно исправить или приложить
                <textarea name="instructions" maxlength="2000" disabled></textarea>
            </label>
            ${feedback()}
            <div class="actions"><button class="button" type="submit">Сохранить действие</button></div>
        </form>
    </section>`;
}

function renderRequest(request, permits) {
    const officer = state.account.role === 'officer';
    const draft = request.requestType === 'application' && !request.submittedAt ? new ApplicationForm(request) : null;
    const correcting = !officer && request.status === 'needs_correction';
    const reviewing = officer && ['in_review', 'approved'].includes(request.status);
    main.innerHTML = `<div class="stack">
        <div class="heading-bar">
            ${heading(typeLabel(request.requestType) + ' № ' + request.id, '', '#home')}
            ${badge(request.status)}
        </div>
        ${flashNotice()}
        ${requestResult(request)}
        ${correctionHistory(request)}
        ${correcting ? correctionForm(request, permits) : ''}
        <div class="columns">
            ${requestSummary(request, officer)}
            <div class="stack">${requestFiles(request)}${requestHistory(request)}</div>
        </div>
        ${draft ? draft.template() : ''}
        ${reviewing ? reviewForm(request) : ''}
    </div>`;
    draft?.bind();
    if (correcting) {
        const form = main.querySelector('#correction-form');
        if (request.requestType === 'annual_notice') bindNoticeFields(form);
        bindForm(form, async data => {
            const files = data.getAll('files').filter(file => file.size > 0);
            if (files.length > 3) throw new Error('Добавьте до трёх файлов.');
            const changes = request.requestType === 'application'
                ? { ...questionnaireData(data), readyOn: data.get('readyOn') }
                : noticeData(data);
            await api(`/requests/${request.id}/correction`, {
                changes, files: await Promise.all(files.map(file => readFile(file, 'additional')))
            });
            window.scrollTo(0, 0);
            go('request-' + request.id, 'Дополнение отправлено. Обращение снова на рассмотрении.');
        });
    }
    if (reviewing) {
        const form = main.querySelector('#review-form');
        form.querySelector('select')?.addEventListener('change', event => {
            for (const field of form.querySelectorAll('[data-action]')) {
                const visible = field.dataset.action === event.target.value;
                field.hidden = !visible;
                field.querySelector('textarea').disabled = !visible;
                field.querySelector('textarea').required = visible;
            }
        });
        bindForm(form, async data => {
            await api(`/requests/${request.id}/review`, Object.fromEntries(data));
            window.scrollTo(0, 0);
            go('request-' + request.id, 'Действие сохранено. Статус обращения обновлён.');
        });
    }
}

async function render() {
    const cycle = ++revision;
    const route = location.hash.slice(1) || 'home';
    chrome(route);
    if (!state.account) return renderAuth();
    const isApplicant = state.account.role === 'applicant';
    const requestId = /^request-(\d+)$/.exec(route)?.[1];
    main.innerHTML = '<p class="loading" role="status">Загрузка…</p>';
    try {
        if (route === 'application' && isApplicant) {
            renderQuestionnaire();
        } else if (route === 'notice' && isApplicant) {
            const permits = await api('/permits');
            if (cycle === revision) renderNotice(permits);
        } else if (requestId) {
            const request = await api('/requests/' + requestId);
            const permits = isApplicant && request.requestType === 'annual_notice' && request.status === 'needs_correction'
                ? await api('/permits') : [];
            if (cycle === revision) renderRequest(request, permits);
        } else {
            const completed = route === 'completed';
            const requests = await api('/requests' + (completed ? '?view=completed' : ''));
            if (cycle === revision) renderList(requests, completed);
        }
    } catch (error) {
        if (cycle === revision) main.innerHTML = `<div class="stack">${heading('Личный кабинет')}
            <p class="feedback" role="alert">${escape(error.message)}</p><a href="#home">К списку обращений</a></div>`;
    }
}

window.addEventListener('hashchange', () => {
    window.scrollTo(0, 0);
    render();
});
try {
    Object.assign(state, await api('/me'));
    render();
} catch (error) {
    main.innerHTML = `<p class="feedback" role="alert">${escape(error.message)}</p>`;
}
