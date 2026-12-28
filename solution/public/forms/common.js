import { escape } from '../views.js';

function showError(container, error, documentLabels) {
    const fields = error.data?.invalidFields ?? [];
    const missing = (error.data?.missingDocuments ?? []).map(type => documentLabels[type] ?? type);
    container.hidden = false;
    container.innerHTML = `<p>${escape(error.message)}</p>
        ${fields.length ? `<ul>${fields.map(text => `<li>${escape(text)}</li>`).join('')}</ul>` : ''}
        ${missing.length ? `<p>Нужно приложить</p><ul>${missing.map(text => `<li>${escape(text)}</li>`).join('')}</ul>` : ''}`;
}

export function bindForm(form, handler, documentLabels = {}) {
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
            showError(errors, error, documentLabels);
        } finally {
            submit.disabled = false;
        }
    });
}

export function readFile(file, documentType) {
    if (file.size > 3 * 1024 * 1024) throw new Error('Размер файла должен быть до 3 МБ.');
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Не удалось прочитать выбранный файл.'));
        reader.onload = () => resolve({ fileName: file.name, documentType, content: reader.result.split(',')[1] });
        reader.readAsDataURL(file);
    });
}

export const allowedFiles = '.pdf,.png,.jpg,.jpeg';
