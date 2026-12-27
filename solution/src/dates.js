import { readFileSync } from 'node:fs';

const timeZone = process.env.APP_TIME_ZONE || 'Asia/Yekaterinburg';
const localDateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
});
const calendarPath = process.env.WORK_CALENDAR_FILE || new URL('../config/work-calendar.json', import.meta.url);
const calendar = JSON.parse(readFileSync(calendarPath, 'utf8'));
for (const name of ['weekendDays', 'holidays', 'workingDays', 'nonWorkingDays']) {
    if (!Array.isArray(calendar[name])) throw new Error(`Укажите массив ${name} в производственном календаре.`);
}
const weekendDays = new Set(calendar.weekendDays);
if (weekendDays.size >= 7 || calendar.weekendDays.some(day => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('В weekendDays укажите номера дней недели от 0 до 6, оставив хотя бы один рабочий день.');
}
const holidays = new Set(calendar.holidays);
const workingDays = new Set(calendar.workingDays);
const nonWorkingDays = new Set(calendar.nonWorkingDays);

export function today() {
    return localDate(new Date());
}

export function localDate(value) {
    return localDateFormat.format(value);
}

export function addDays(value, days) {
    const date = new Date(`${value}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

export function addWorkingDays(value, days) {
    let result = value;
    let remaining = days;
    while (remaining > 0) {
        result = addDays(result, 1);
        if (isWorkingDay(result)) remaining -= 1;
    }
    return result;
}

function isWorkingDay(value) {
    if (workingDays.has(value)) return true;
    if (nonWorkingDays.has(value)) return false;
    const weekday = new Date(`${value}T00:00:00Z`).getUTCDay();
    return !weekendDays.has(weekday) && !holidays.has(value.slice(5));
}

export function anniversary(issuedOn, years) {
    const [year, month, day] = issuedOn.split('-').map(Number);
    const targetYear = year + years;
    const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
    return new Date(Date.UTC(targetYear, month - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
}
