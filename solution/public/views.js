export const statusLabels = {
    draft: 'Черновик', in_review: 'На рассмотрении', needs_correction: 'Требуется дополнение',
    approved: 'Одобрено', refused: 'Отказано', issued: 'ВНЖ выдан', accepted: 'Принято'
};

export function escape(value = '') {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
}

export function date(value) {
    return value ? new Date(value + 'T00:00:00Z').toLocaleDateString('ru-RU', { timeZone: 'UTC' }) : '—';
}

export function timestamp(value) {
    return value ? new Date(value).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

export function money(value) {
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' }).format(Number(value));
}

export function typeLabel(type) {
    return type === 'annual_notice' ? 'Ежегодное уведомление' : 'Заявление на ВНЖ';
}

export function badge(value) {
    const status = value && Object.hasOwn(statusLabels, value) ? value : 'draft';
    return `<span class="status ${status}">${statusLabels[status]}</span>`;
}

export function heading(title, description = '', back = '') {
    return `<div class="page-heading">
        ${back ? `<a class="back" href="${back}">К списку обращений</a>` : ''}
        <h1>${escape(title)}</h1>${description ? `<p class="muted">${escape(description)}</p>` : ''}
    </div>`;
}

export function requestList(requests, empty, officer = false) {
    if (!requests.length) return `<div class="empty"><p>${escape(empty)}</p></div>`;
    return `<ul class="request-list">${requests.map(request => `<li>
        <a href="#request-${request.id}">
            <span><strong>${typeLabel(request.requestType)} · № ${request.id}</strong>
                <small>${escape(timestamp(request.submittedAt || request.createdAt))}${officer ? ' · ' + escape(request.phone) : ''}</small>
            </span>
            ${badge(request.status)}
        </a>
    </li>`).join('')}</ul>`;
}

export function details(items) {
    return `<dl class="details">${items.map(([label, value]) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join('')}</dl>`;
}

export function feedback() {
    return '<div class="feedback wide" data-feedback role="alert" hidden></div>';
}

export function requestSummary(request, officer) {
    const items = [];
    const { revisedPreparation, latePreparation, lateSubmission } = request;
    if (officer) items.push(['Телефон заявителя', request.phone]);
    if (request.questionnaire) {
        items.push(['Планируемый срок проживания', request.questionnaire.plannedStayMonths + ' мес.'],
            ['Наличие ВНЖ по анкете', request.questionnaire.hasResidencePermit ? 'Да' : 'Нет'],
            ['Основание обращения', request.questionnaire.applicationBasis],
            ['Дата возникновения основания', date(request.questionnaire.basisSince)],
            ['Срок подготовки комплекта', date(request.preparationDeadline)]);
        if (request.documentsReadyOn) {
            items.push([revisedPreparation ? 'Комплект готов по дополнению' : 'Комплект готов', date(request.documentsReadyOn)]);
        }
    } else {
        items.push(['Номер ВНЖ', request.permit?.number], ['ВНЖ выдан', date(request.permit?.issuedOn)],
            ['Период подтверждения', date(request.periodStart) + ' — ' + date(request.periodEnd)],
            ['Адрес проживания', request.residenceAddress], ['Доход за период', money(request.incomeAmount)]);
    }
    if (request.submissionDate) items.push(['Подано', date(request.submissionDate)]);
    if (request.correctionDate) items.push(['Последнее дополнение', date(request.correctionDate)]);
    if (request.readinessCorrectionDate) items.push(['Дата ответа с новой датой готовности', date(request.readinessCorrectionDate)]);
    if (request.submissionDeadline) items.push(['Крайняя дата подачи', date(request.submissionDeadline)]);
    return `<section class="panel stack"><h2>Сведения об обращении</h2>${details(items)}
        ${latePreparation || lateSubmission || lateSubmission === null ? `<div class="notice attention">
            ${latePreparation ? '<p>Комплект подготовлен после указанного срока.</p>' : ''}
            ${lateSubmission ? (revisedPreparation ? '<p>Дополнение отправлено после указанного срока.</p>' : '<p>Обращение подано после указанного срока.</p>') : ''}
            ${lateSubmission === null ? '<p>По истории обращения нельзя определить, когда была уточнена дата готовности комплекта.</p>' : ''}
        </div>` : ''}
    </section>`;
}

export function requestFiles(request, documentLabels) {
    return `<section class="panel stack"><h2>Вложения</h2>
        ${request.attachments.length ? `<ul class="files">${request.attachments.map(file => `<li>
            <a href="/api/requests/${request.id}/attachments/${file.id}">${escape(file.fileName)}</a>
            <span class="muted small">${escape(documentLabels[file.documentType] ?? file.documentType)}${file.correctionRequestId ? ' · ответ сотруднику' : ''}</span>
        </li>`).join('')}</ul>` : '<p class="muted">Файлы ещё не прикреплены.</p>'}
    </section>`;
}

export function requestResult(request) {
    if (!request.result) return '';
    return `<section class="panel stack"><h2>Результат рассмотрения</h2>
        <div class="notice ${request.result.outcome === 'refused' ? 'attention' : 'success'}">
            <p><strong>${escape(statusLabels[request.result.outcome])}</strong> · ${escape(timestamp(request.result.publishedAt))}</p>
            ${request.result.refusalReason ? `<p>${escape(request.result.refusalReason)}</p>` : ''}
        </div>
        ${request.requestType === 'application' && request.permit ? details([
            ['Номер выданного ВНЖ', request.permit.number], ['Дата выдачи', date(request.permit.issuedOn)]
        ]) : ''}
    </section>`;
}

export function requestHistory(request) {
    if (!request.history.length) return '';
    return `<section class="panel stack"><h2>История статусов</h2><ol class="timeline">
        ${request.history.map(event => `<li>${badge(event.status)}<time class="small muted" datetime="${escape(event.changedAt)}">
            ${escape(timestamp(event.changedAt))}</time></li>`).join('')}
    </ol></section>`;
}

export function correctionHistory(request) {
    if (!request.corrections.length) return '';
    return `<section class="panel stack"><h2>Запросы на дополнение</h2>
        ${request.corrections.map(item => `<div class="notice ${item.respondedAt ? '' : 'attention'}">
            <p>${escape(item.instructions)}</p>
            <p class="small">${escape(timestamp(item.requestedAt))}
                ${item.respondedAt ? ' · ответ отправлен ' + escape(timestamp(item.respondedAt)) : ''}
            </p>
        </div>`).join('')}
    </section>`;
}
