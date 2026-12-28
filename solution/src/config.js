import { readFileSync } from 'node:fs';

export const rules = JSON.parse(readFileSync(new URL('../config/rules.json', import.meta.url), 'utf8'));

for (const name of ['stayThresholdMonths', 'preparationDays', 'submissionWorkingDays', 'confirmationDays']) {
    if (!Number.isInteger(rules[name]) || rules[name] < 1) {
        throw new Error(`Укажите положительное целое число для ${name} в config/rules.json.`);
    }
}

export const documentTypes = JSON.parse(readFileSync(new URL('../config/documents.json', import.meta.url), 'utf8'));
if (documentTypes?.additional?.required !== false) {
    throw new Error('В config/documents.json должен быть необязательный тип документа additional.');
}
for (const [type, document] of Object.entries(documentTypes)) {
    if (!/^[a-z][a-z0-9_]*$/.test(type) || typeof document?.label !== 'string'
        || !document.label.trim() || typeof document.required !== 'boolean') {
        throw new Error(`Проверьте код, название и обязательность типа ${type} в config/documents.json.`);
    }
}
export const requiredDocumentTypes = Object.keys(documentTypes).filter(type => documentTypes[type].required);
export const documentLabels = Object.fromEntries(Object.entries(documentTypes).map(([type, document]) => [type, document.label]));
