import { escape, feedback } from '../views.js';
import { allowedFiles, bindForm, readFile } from './common.js';
import { bindNoticeFields, noticeData, noticeFields } from './notice.js';
import { questionnaireData, questionnaireFields } from './questionnaire.js';

export function correctionForm(request, permits, today) {
    const application = request.requestType === 'application';
    return `<section class="panel stack"><h2>Дополнить обращение</h2>
        <form class="form-grid cols" id="correction-form">
            ${application ? questionnaireFields(today, request.questionnaire) + `
                <label class="field">Дата готовности комплекта
                    <input name="readyOn" type="date" max="${today}" value="${escape(request.documentsReadyOn)}" required>
                </label>` : noticeFields(today, permits, request)}
            <label class="field wide">Дополнительные документы
                <input type="file" name="files" accept="${allowedFiles}" multiple>
                <small>До трёх файлов, до 3 МБ каждый.</small>
            </label>
            ${feedback()}
            <div class="actions wide"><button class="button" type="submit">Отправить дополнение</button></div>
        </form>
    </section>`;
}

export function bindCorrection({ main, api, go }, request) {
    const form = main.querySelector('#correction-form');
    if (request.requestType === 'annual_notice') bindNoticeFields(form);
    bindForm(form, async data => {
        const files = data.getAll('files').filter(file => file.size > 0);
        if (files.length > 3) throw new Error('Добавьте до трёх файлов.');
        const changes = request.requestType === 'application'
            ? { ...questionnaireData(data), readyOn: data.get('readyOn') }
            : noticeData(data);
        await api(`/requests/${request.id}/correction`, {
            method: 'POST', body: { changes, files: await Promise.all(files.map(file => readFile(file, 'additional'))) }
        });
        window.scrollTo(0, 0);
        go('request-' + request.id, 'Дополнение отправлено. Обращение снова на рассмотрении.');
    });
}
