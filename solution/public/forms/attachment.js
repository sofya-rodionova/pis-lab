import { escape, feedback } from '../views.js';
import { allowedFiles, bindForm, readFile } from './common.js';

export function attachmentForm(documentLabels) {
    return `<form class="form-grid cols" id="attachment-form">
        <label class="field">Вид документа <select name="documentType">${Object.entries(documentLabels).map(([type, label]) =>
            `<option value="${escape(type)}">${escape(label)}</option>`).join('')}</select></label>
        <label class="field">Файл <input type="file" name="file" accept="${allowedFiles}" required>
            <small>PDF, PNG или JPEG до 3 МБ.</small></label>
        ${feedback()}
        <div class="actions wide"><button class="button secondary" type="submit">Прикрепить документ</button></div>
    </form>`;
}

export function bindAttachment({ main, api, go }, requestId) {
    bindForm(main.querySelector('#attachment-form'), async data => {
        const body = await readFile(data.get('file'), data.get('documentType'));
        await api(`/applications/${requestId}/attachments`, { method: 'POST', body });
        go('request-' + requestId, 'Документ прикреплён.');
    });
}
