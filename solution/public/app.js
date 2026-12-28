import {
    badge, correctionHistory, escape, heading, requestFiles, requestHistory, requestList, requestResult, requestSummary, typeLabel
} from './views.js';
import { ApplicationForm } from './forms/application.js';
import { attachmentForm, bindAttachment } from './forms/attachment.js';
import { renderAuth } from './forms/auth.js';
import { bindCorrection, correctionForm } from './forms/correction.js';
import { bindIssuance, issuanceForm } from './forms/issuance.js';
import { renderNotice } from './forms/notice.js';
import { renderQuestionnaire } from './forms/questionnaire.js';
import { bindReview, reviewForm } from './forms/review.js';

const main = document.querySelector('#content');
const navigation = document.querySelector('#navigation');
const layout = document.querySelector('#layout');
const accountBox = document.querySelector('#account');
const state = { account: null, today: '', flash: '', authMode: 'login', draftDates: new Map() };
const formPage = { main, state, api, go };
let revision = 0;

async function api(path, { method = 'GET', body } = {}) {
    const options = { method };
    if (body !== undefined) {
        options.headers = { 'Content-Type': 'application/json' };
        options.body = JSON.stringify(body);
    }
    const response = await fetch('/api' + path, options);
    if (response.status === 204) return;
    const data = await response.json();
    if (!response.ok) {
        if (response.status === 401 && !['/accounts', '/sessions'].includes(path) && state.account) {
            state.account = null;
            render();
        }
        throw Object.assign(new Error(data.message || 'Проверьте данные перед отправкой.'), { data });
    }
    return data;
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
            await api('/sessions/current', { method: 'DELETE' });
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

function renderRequest(request, permits) {
    const officer = state.account.role === 'officer';
    const draft = request.requestType === 'application' && !request.submittedAt ? new ApplicationForm(request, formPage) : null;
    const correcting = !officer && request.status === 'needs_correction';
    const reviewing = officer && request.status === 'in_review';
    const issuing = officer && request.status === 'approved';
    main.innerHTML = `<div class="stack">
        <div class="heading-bar">
            ${heading(typeLabel(request.requestType) + ' № ' + request.id, '', '#home')}
            ${badge(request.status)}
        </div>
        ${flashNotice()}
        ${requestResult(request)}
        ${correctionHistory(request)}
        ${correcting ? correctionForm(request, permits, state.today) : ''}
        <div class="columns">
            ${requestSummary(request, officer)}
            <div class="stack">${requestFiles(request, state.documentLabels)}${requestHistory(request)}</div>
        </div>
        ${draft ? `<section class="panel stack"><h2>Подача заявления</h2>
            ${attachmentForm(state.documentLabels)}
            ${draft.template()}
        </section>` : ''}
        ${reviewing ? reviewForm(request) : ''}
        ${issuing ? issuanceForm(state.today) : ''}
    </div>`;
    if (draft) {
        bindAttachment(formPage, request.id);
        draft.bind(main);
    }
    if (correcting) bindCorrection(formPage, request);
    if (reviewing) bindReview(formPage, request);
    if (issuing) bindIssuance(formPage, request.id);
}

async function render() {
    const cycle = ++revision;
    const route = location.hash.slice(1) || 'home';
    chrome(route);
    if (!state.account) return renderAuth(formPage);
    const isApplicant = state.account.role === 'applicant';
    const requestId = /^request-(\d+)$/.exec(route)?.[1];
    main.innerHTML = '<p class="loading" role="status">Загрузка…</p>';
    try {
        if (route === 'application' && isApplicant) {
            renderQuestionnaire(formPage);
        } else if (route === 'notice' && isApplicant) {
            const permits = await api('/permits');
            if (cycle === revision) renderNotice(formPage, permits);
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
