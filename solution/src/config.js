import { readFileSync } from 'node:fs';

export const rules = JSON.parse(readFileSync(new URL('../config/rules.json', import.meta.url), 'utf8'));

for (const name of ['stayThresholdMonths', 'preparationDays', 'submissionWorkingDays', 'confirmationDays']) {
    if (!Number.isInteger(rules[name]) || rules[name] < 1) {
        throw new Error(`Укажите положительное целое число для ${name} в config/rules.json.`);
    }
}
