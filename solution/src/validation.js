import { documentTypes } from './config.js';

export class InputError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

export function id(value) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1 || number > 2147483647) {
        throw new InputError('Укажите корректный номер записи.');
    }
    return number;
}

export function requiredText(value, label, maxLength) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength || value.includes('\0')) {
        throw new InputError(`Заполните поле «${label}» (до ${maxLength} символов).`);
    }
    return value.trim();
}

export function isDate(value) {
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function pastDate(value, label, today) {
    if (!isDate(value) || value > today) {
        throw new InputError(`Укажите корректную дату в поле «${label}». Дата должна быть не позже сегодняшней.`);
    }
    return value;
}

const fileSignatures = [
    { extension: /\.pdf$/i, bytes: Buffer.from('%PDF-') },
    { extension: /\.png$/i, bytes: Buffer.from('89504e470d0a1a0a', 'hex') },
    { extension: /\.jpe?g$/i, bytes: Buffer.from('ffd8ff', 'hex') }
];
export function readAttachment(value) {
    const fileName = requiredText(value?.fileName, 'Имя файла', 160);
    if (typeof value.documentType !== 'string' || !Object.hasOwn(documentTypes, value.documentType)) {
        throw new InputError('Выберите допустимый вид документа.');
    }
    if (typeof value.content !== 'string'
        || !/^[\w+/]+={0,2}$/.test(value.content) || value.content.length > 4 * 1024 * 1024) {
        throw new InputError('Выберите документ в формате PDF, PNG или JPEG размером до 3 МБ.');
    }
    const fileContent = Buffer.from(value.content, 'base64');
    const valid = fileSignatures.some(({ extension, bytes }) =>
        extension.test(fileName) && fileContent.subarray(0, bytes.length).equals(bytes));
    if (!valid || fileContent.length > 3 * 1024 * 1024) {
        throw new InputError('Выберите документ в формате PDF, PNG или JPEG размером до 3 МБ.');
    }
    return { documentType: value.documentType, fileName, fileContent };
}
