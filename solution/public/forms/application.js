import { documentLabels, escape, feedback } from '../views.js';
import { allowedFiles, bindForm, readFile } from './common.js';

export class ApplicationForm {
    constructor(request, { state, api, go }) {
        this.state = state;
        this.api = api;
        this.go = go;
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
                    <input name="readyOn" type="date" max="${this.state.today}" value="${escape(this.readyOn)}" required>
                    <small>Срок подачи со дня подготовки комплекта — ${this.state.rules.submissionWorkingDays} раб. дн.</small>
                </label>
                ${feedback()}
                <div class="actions wide"><button class="button" type="submit">Подать заявление</button></div>
            </form>
        </section>`;
    }

    bind(main) {
        const { state, api, go } = this;
        const readyOn = main.querySelector('[name="readyOn"]');
        readyOn.addEventListener('input', () => state.draftDates.set(this.requestId, readyOn.value));
        bindForm(main.querySelector('#attachment-form'), async data => {
            const body = await readFile(data.get('file'), data.get('documentType'));
            await api(`/applications/${this.requestId}/attachments`, { method: 'POST', body });
            go('request-' + this.requestId, 'Документ прикреплён.');
        });
        bindForm(main.querySelector('#submit-application-form'), async data => {
            const result = await this.submit(this.requestId, data.get('readyOn'));
            this.showResult(result);
        });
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
