import { escape, feedback } from '../views.js';
import { bindForm } from './common.js';

export class ApplicationForm {
    constructor(request, { state, api, go }) {
        this.state = state;
        this.api = api;
        this.go = go;
        this.requestId = request.id;
        this.readyOn = state.draftDates.get(request.id) || request.documentsReadyOn || '';
    }

    template() {
        return `<form class="form-grid cols" id="submit-application-form">
            <label class="field wide">Дата готовности комплекта
                <input name="readyOn" type="date" max="${this.state.today}" value="${escape(this.readyOn)}" required>
                <small>Срок подачи со дня подготовки комплекта — ${this.state.rules.submissionWorkingDays} раб. дн.</small>
            </label>
            ${feedback()}
            <div class="actions wide"><button class="button" type="submit">Подать заявление</button></div>
        </form>`;
    }

    bind(main) {
        const form = main.querySelector('#submit-application-form');
        const readyOn = form.querySelector('[name="readyOn"]');
        readyOn.addEventListener('input', () => this.state.draftDates.set(this.requestId, readyOn.value));
        bindForm(form, async data => {
            const result = await this.submit(this.requestId, data.get('readyOn'));
            this.showResult(result);
        }, this.state.documentLabels);
    }

    submit(requestId, readyOn) {
        return this.api(`/applications/${requestId}/submissions`, { method: 'POST', body: { readyOn } });
    }

    showResult(result) {
        this.state.draftDates.delete(result.requestId);
        window.scrollTo(0, 0);
        this.go('request-' + result.requestId, `Заявление № ${result.requestId} принято к рассмотрению.`);
    }
}
