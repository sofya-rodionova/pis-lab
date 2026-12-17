import { readFileSync } from 'node:fs';

const timeZone = process.env.APP_TIME_ZONE || 'Asia/Yekaterinburg';
const localDateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
});
const calendarPath = process.env.WORK_CALENDAR_FILE;
const calendar = calendarPath ? JSON.parse(readFileSync(calendarPath, 'utf8')) : {};
const workingDays = new Set(calendar.workingDays ?? []);
const nonWorkingDays = new Set(calendar.nonWorkingDays ?? []);
const holidays = new Set([
    '01-01', '01-02', '01-03', '01-04', '01-05', '01-06', '01-07', '01-08',
    '02-23', '03-08', '05-01', '05-09', '06-12', '11-04'
]);
const transferredDaysOff = new Set([
    '2026-01-09', '2026-03-09', '2026-05-11', '2026-12-31',
    '2027-02-22', '2027-05-03', '2027-05-10', '2027-06-14', '2027-11-05', '2027-12-31'
]);
const transferredWorkingDays = new Set(['2027-02-20']);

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
    if (transferredWorkingDays.has(value)) return true;
    const weekday = new Date(`${value}T00:00:00Z`).getUTCDay();
    return weekday >= 1 && weekday <= 5 && !holidays.has(value.slice(5)) && !transferredDaysOff.has(value);
}

export function anniversary(issuedOn, years) {
    const [year, month, day] = issuedOn.split('-').map(Number);
    const targetYear = year + years;
    const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
    return new Date(Date.UTC(targetYear, month - 1, Math.min(day, lastDay))).toISOString().slice(0, 10);
}
