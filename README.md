# Миграционные услуги

Тема 11 «Получение вида на жительство», команда "1".

Состав команды:

- Баковкина Анна Владимировна
- Родионова Софья Дмитриевна

Учебный портал для подачи заявлений на ВНЖ и ежегодных уведомлений о подтверждении проживания. В нём работают два кабинета. Заявитель подаёт и дополняет обращения, а сотрудник МВД рассматривает их и фиксирует результаты. Данные и файлы хранятся в PostgreSQL.

- Отчёт о лабораторной работе: README.md 
- Видеоотчёт с демонстрацией обеих ролей: report/pis.mp4
- Исходный код: solution/

## Запуск для проверки

Нужны Node.js 22.9 или новее с npm и PostgreSQL с клиентом `psql.exe`. Создайте базу `pis_vnz`, владельцем которой является роль `pis_app` с правом входа. Примените миграции из корня репозитория.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\solution\scripts\Migrate.ps1 -Database pis_vnz -User pis_app
Set-Location .\solution
if (-not (Test-Path .env)) { New-Item -ItemType File -Path .env | Out-Null }
notepad .env
```

Заполните `solution/.env` следующими параметрами, указав свой пароль роли `pis_app` в `PGPASSWORD`. При необходимости измените адрес, порт и имена базы и роли.

```dotenv
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=pis_vnz
PGUSER=pis_app
PGPASSWORD=replace_with_your_password
APP_HOST=127.0.0.1
APP_PORT=3000
APP_TIME_ZONE=Asia/Yekaterinburg
```

Сохраните файл и выполните команды ниже из каталога `solution`.

```powershell
npm.cmd ci
npm.cmd start
```

Откройте [http://127.0.0.1:3000](http://127.0.0.1:3000). Учебная учётная запись сотрудника создаётся миграцией, номер телефона `+79000000011`. Заявитель регистрируется со своим учебным номером. Код подтверждения для обеих ролей — `123456`.

