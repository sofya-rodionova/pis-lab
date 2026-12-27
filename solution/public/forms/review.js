import { feedback } from '../views.js';
import { bindForm } from './common.js';

export function reviewForm(request, today) {
    if (request.status === 'approved') {
        return `<section class="panel stack"><h2>Фиксация выдачи ВНЖ</h2>
            <form id="review-form" class="form-grid cols">
                <input type="hidden" name="action" value="issued">
                <label class="field">Номер ВНЖ <input name="number" maxlength="80" required></label>
                <label class="field">Дата выдачи <input name="issuedOn" type="date" max="${today}" required></label>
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

export function bindReview({ main, api, go }, request) {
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
        await api(`/requests/${request.id}/review`, { method: 'POST', body: Object.fromEntries(data) });
        window.scrollTo(0, 0);
        go('request-' + request.id, 'Действие сохранено. Статус обращения обновлён.');
    });
}
