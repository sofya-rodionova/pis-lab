import { feedback } from '../views.js';
import { bindForm } from './common.js';

export function issuanceForm(today) {
    return `<section class="panel stack"><h2>Фиксация выдачи ВНЖ</h2>
        <form id="issuance-form" class="form-grid cols">
            <input type="hidden" name="action" value="issued">
            <label class="field">Номер ВНЖ <input name="number" maxlength="80" required></label>
            <label class="field">Дата выдачи <input name="issuedOn" type="date" max="${today}" required></label>
            ${feedback()}
            <div class="actions wide"><button class="button" type="submit">Зафиксировать выдачу</button></div>
        </form>
    </section>`;
}

export function bindIssuance({ main, api, go }, requestId) {
    bindForm(main.querySelector('#issuance-form'), async data => {
        await api(`/requests/${requestId}/review`, { method: 'POST', body: Object.fromEntries(data) });
        window.scrollTo(0, 0);
        go('request-' + requestId, 'Действие сохранено. Статус обращения обновлён.');
    });
}
