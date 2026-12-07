# Лабораторная работа № 2. ER-диаграмма «Получение вида на жительство»

```mermaid
erDiagram
    direction TB

    ACCOUNT["Учётная запись"] {
        int id PK
        string phone UK
        string role
    }

    QUESTIONNAIRE["Анкета заявителя"] {
        int id PK
        int applicant_id FK
        int planned_stay_months
        boolean has_residence_permit
        string application_basis
        date basis_since
    }

    REQUEST["Обращение"] {
        int id PK
        int applicant_id FK
        string request_type
        datetime created_at
        datetime submitted_at
    }

    APPLICATION["Заявление на ВНЖ"] {
        int request_id PK, FK
        int questionnaire_id FK, UK
        date documents_ready_on
    }

    RESIDENCE_PERMIT["Вид на жительство"] {
        int id PK
        int holder_id FK
        int application_id FK, UK
        string number
        date issued_on
    }

    ANNUAL_NOTICE["Ежегодное уведомление"] {
        int request_id PK, FK
        int residence_permit_id FK
        date period_start
        date period_end
        string residence_address
        decimal income_amount
    }

    ATTACHMENT["Вложение"] {
        int id PK
        int request_id FK
        int correction_request_id FK
        string document_type
        string file_name
        binary file_content
        datetime uploaded_at
    }

    CORRECTION_REQUEST["Запрос на дополнение"] {
        int id PK
        int request_id FK
        int officer_id FK
        text instructions
        datetime requested_at
        datetime responded_at
    }

    REVIEW_RESULT["Результат рассмотрения"] {
        int id PK
        int request_id FK, UK
        int officer_id FK
        string outcome
        text refusal_reason
        datetime published_at
    }

    STATUS_EVENT["Запись истории статусов"] {
        int id PK
        int request_id FK
        int changed_by_id FK
        string status
        datetime changed_at
    }

    ACCOUNT ||..o{ QUESTIONNAIRE : "заполняет"
    ACCOUNT ||..o{ REQUEST : "создаёт"
    ACCOUNT ||..o{ RESIDENCE_PERMIT : "владеет"
    ACCOUNT ||..o{ CORRECTION_REQUEST : "запрашивает дополнение"
    ACCOUNT ||..o{ REVIEW_RESULT : "публикует результат"
    ACCOUNT ||..o{ STATUS_EVENT : "инициирует переход"

    REQUEST ||--o| APPLICATION : "содержит заявление"
    REQUEST ||--o| ANNUAL_NOTICE : "содержит уведомление"
    QUESTIONNAIRE ||..o| APPLICATION : "служит основой"
    APPLICATION |o..o| RESIDENCE_PERMIT : "завершается выдачей"
    RESIDENCE_PERMIT ||..o{ ANNUAL_NOTICE : "указывается в уведомлении"

    REQUEST ||..o{ ATTACHMENT : "содержит файлы"
    REQUEST ||..o{ CORRECTION_REQUEST : "получает запросы"
    CORRECTION_REQUEST |o..o{ ATTACHMENT : "дополняется файлами"
    REQUEST ||..o| REVIEW_RESULT : "получает результат"
    REQUEST ||..o{ STATUS_EVENT : "хранит историю"
```

Обращение объединяет общие данные двух услуг. Оно принадлежит одному заявителю и содержит либо одно заявление на ВНЖ, либо одно ежегодное уведомление. Анкета для заявления на ВНЖ должна принадлежать заявителю, указанному в обращении. В ежегодном уведомлении заявитель по обращению должен быть владельцем указанного ВНЖ. Поле `request_type` указывает вид обращения. `PK` обозначает первичный ключ, `FK` — внешний ключ, `UK` — уникальное значение.

| Сущность | Назначение | Прецеденты |
| --- | --- | --- |
| Учётная запись | Хранит уникальный номер телефона и роль пользователя в портале. Роль определяет, какие действия доступны заявителю или сотруднику МВД. | UC-01–UC-03 |
| Анкета заявителя | Хранит указанные заявителем срок проживания, наличие ВНЖ, основание обращения и дату его возникновения. Анкета может существовать до оформления заявления и служит источником его исходных данных. По п. 11.1 маршрут применим, если заявитель планирует проживать в РФ более трёх лет (`planned_stay_months > 36`) и ещё не имеет ВНЖ (`has_residence_permit = false`). Комплект нужно подготовить в течение 30 календарных дней со дня возникновения основания (`basis_since`). Фактическую дату готовности берут из `APPLICATION.documents_ready_on`. | UC-04, UC-05 |
| Обращение | Хранит владельца, вид обращения и дату создания. Дата подачи появляется при отправке обращения. По владельцу можно найти все его заявления и уведомления. | UC-05, UC-11, UC-13–UC-15 |
| Заявление на ВНЖ | Связывает обращение с заполненной анкетой и хранит дату готовности комплекта документов. По п. 11.2 заявление подают в течение 10 рабочих дней со дня подготовки комплекта (`documents_ready_on`). Для проверки срока используют фактическую дату подачи из `REQUEST.submitted_at`. | UC-05–UC-07 |
| Вид на жительство | Хранит владельца, номер и дату выдачи документа. Ссылка на заявление заполняется при фиксации выдачи через портал. При выдаче ВНЖ по заявлению `RESIDENCE_PERMIT.holder_id` должен совпадать с `REQUEST.applicant_id` обращения, на которое ссылается `APPLICATION.request_id`. Для ВНЖ, выданного вне портала, сохраняются реквизиты, введённые заявителем. | UC-10, UC-11, UC-13 |
| Ежегодное уведомление | Связывает обращение с конкретным ВНЖ и хранит период подтверждения, адрес и доход, указанные заявителем. По п. 11.3 уведомление подают в течение 60 календарных дней после каждой годовщины выдачи ВНЖ. Годовщину для указанного периода определяют по `RESIDENCE_PERMIT.issued_on`, а фактическую дату подачи берут из `REQUEST.submitted_at`. | UC-11, UC-12 |
| Вложение | Хранит имя и содержимое файла. По типу вложения различаются подтверждения дохода, места проживания, медицинские и языковые документы. Файл, добавленный по запросу сотрудника, связан с этим запросом в том же обращении. | UC-06, UC-09 |
| Запрос на дополнение | Хранит сотрудника, дату запроса и указания по исправлению сведений или подаче документов. После ответа заявителя сохраняется его дата. Повторное уточнение оформляется отдельной записью в том же обращении. | UC-08, UC-09 |
| Результат рассмотрения | Хранит одобрение заявления, отказ или подтверждение приёма уведомления, а также сотрудника и дату публикации. При отказе сохраняет причину. Данные фактической выдачи доступны через запись о ВНЖ. | UC-07, UC-10, UC-12, UC-13 |
| Запись истории статусов | Каждый переход сохраняется как отдельная запись с датой, статусом и инициатором. Последняя запись определяет текущий статус. По истории можно выбрать завершённые обращения для списка ранее оказанных услуг. | UC-05, UC-07–UC-12, UC-14, UC-15 |
