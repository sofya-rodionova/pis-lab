import { date, escape, feedback, heading } from '../views.js';
import { bindForm } from './common.js';

export function noticeFields(today, permits, value = {}) {
    const selected = value.permit?.id ? String(value.permit.id) : permits[0] ? String(permits[0].id) : 'external';
    const year = value.permit && value.periodEnd ? Number(value.periodEnd.slice(0, 4)) - Number(value.permit.issuedOn.slice(0, 4)) : '';
    return `<div class="field wide"><label for="permit-choice">Вид на жительство</label>
        <select id="permit-choice" name="permitId" data-permit>
            ${permits.map(permit => `<option value="${permit.id}" ${String(permit.id) === selected ? 'selected' : ''}>
                ${escape(permit.number)} · выдан ${date(permit.issuedOn)}
            </option>`).join('')}
            <option value="external" ${selected === 'external' ? 'selected' : ''}>Ввести реквизиты ранее выданного ВНЖ</option>
        </select>
    </div>
    <label class="field" data-external ${selected === 'external' ? '' : 'hidden'}>Номер ВНЖ
        <input name="number" maxlength="80" ${selected === 'external' ? 'required' : 'disabled'}>
    </label>
    <label class="field" data-external ${selected === 'external' ? '' : 'hidden'}>Дата выдачи ВНЖ
        <input name="issuedOn" type="date" max="${today}" ${selected === 'external' ? 'required' : 'disabled'}>
    </label>
    <label class="field">Год проживания по ВНЖ
        <input name="year" type="number" min="1" max="100" required value="${year}" placeholder="Например, 1">
        <small>Первый год заканчивается в первую годовщину выдачи.</small>
    </label>
    <label class="field">Доход за период, ₽
        <input name="incomeAmount" inputmode="decimal" maxlength="15" required value="${escape(value.incomeAmount)}">
    </label>
    <label class="field wide">Актуальный адрес проживания
        <input name="residenceAddress" maxlength="500" required value="${escape(value.residenceAddress)}">
    </label>`;
}

export function bindNoticeFields(form) {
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

export function noticeData(data) {
    const permitId = data.get('permitId');
    return {
        permitId: permitId === 'external' ? null : permitId,
        number: data.get('number'), issuedOn: data.get('issuedOn'), year: Number(data.get('year')),
        residenceAddress: data.get('residenceAddress'), incomeAmount: data.get('incomeAmount')
    };
}

export function renderNotice({ main, state, api, go }, permits) {
    main.innerHTML = `<div class="stack">
        ${heading('Ежегодное уведомление', 'Укажите период подтверждения и актуальные сведения о проживании.', '#home')}
        <section class="panel stack"><h2>Данные уведомления</h2>
            <p class="notice">Уведомление подают после каждой годовщины выдачи ВНЖ. Срок подачи — ${state.rules.confirmationDays} календ. дн.</p>
            <form id="notice-form" class="form-grid cols">
                ${noticeFields(state.today, permits)}
                ${feedback()}
                <div class="actions wide"><button class="button" type="submit">Направить уведомление</button></div>
            </form>
        </section>
    </div>`;
    bindNoticeFields(main.querySelector('#notice-form'));
    bindForm(main.querySelector('#notice-form'), async data => {
        const request = await api('/notices', { method: 'POST', body: noticeData(data) });
        go('request-' + request.id, 'Уведомление направлено на рассмотрение.');
    });
}
