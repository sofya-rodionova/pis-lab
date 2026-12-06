# Лабораторная работа № 4. Диаграмма последовательностей классов «Подача заявления на ВНЖ»

```mermaid
sequenceDiagram
    actor Applicant as Заявитель
    participant Form as ApplicationForm
    participant Controller as ApplicationController
    participant Service as ApplicationService
    participant Draft as ResidencePermitApplication
    participant Repository as ApplicationRepository

    Applicant->>Form: Нажать «Подать заявление»
    Form->>Controller: submit(requestId, readyOn)
    Controller->>Service: submit(applicantId, requestId, readyOn)
    Service->>Repository: findDraft(requestId, applicantId)
    Repository-->>Service: Черновик с анкетой и вложениями
    Service->>Draft: validateForSubmission(readyOn)
    Draft-->>Service: Ошибки полей и недостающие документы

    alt Поля заполнены и комплект полный
        Service->>Draft: prepareSubmission(readyOn, submittedAt)
        Draft-->>Service: Первая запись истории (statusEvent)
        Service->>Repository: saveSubmission(draft, statusEvent)
        Repository-->>Service: Номер обращения
        Service-->>Controller: Номер и статус «На рассмотрении»
        Controller-->>Form: Номер и статус обращения
        Form-->>Applicant: Показать номер и статус
    else Требуются исправления
        Service-->>Controller: Ошибки полей и недостающие документы
        Controller-->>Form: Данные для исправления формы
        Form-->>Applicant: Показать, что нужно исправить или приложить
    end
```

## Выбранный прецедент

UC-05 «Подать заявление на ВНЖ» начинается в этой диаграмме с нажатия кнопки «Подать заявление». Заявитель уже вошёл в личный кабинет и открыл форму по своей анкете. Загруженные документы связаны с черновиком к моменту отправки(use_case.md,system_sequence.md).

## Участники и методы

| Класс | Действие при подаче заявления |
| --- | --- |
| `ApplicationForm` | Передаёт идентификатор обращения `requestId` и дату готовности комплекта `readyOn`. Показывает подтверждение подачи или ошибки формы. |
| `ApplicationController` | Принимает вызов `submit`, получает `applicantId` из сеанса заявителя, передаёт данные в сервис и возвращает его ответ форме. |
| `ApplicationService` | Загружает черновик, вызывает проверку, передаёт текущее время `submittedAt` при подготовке подачи и организует сохранение. |
| `ResidencePermitApplication` | Метод `validateForSubmission` проверяет дату готовности, обязательные поля и наличие документов. Метод `prepareSubmission` сохраняет обе даты в объекте и формирует первую запись истории со статусом «На рассмотрении». |
| `ApplicationRepository` | Метод `findDraft` загружает обращение заявителя, его анкету и вложения этого обращения. Метод `saveSubmission` записывает дату готовности в `APPLICATION`, дату подачи в `REQUEST` и начальный статус в `STATUS_EVENT` в одной транзакции. |

При успешной подаче заявитель получает номер обращения и статус «На рассмотрении», а заявление появляется в списке сотрудника МВД. Дата готовности и дата подачи позволяют проверить срок из п. 11.2 дорожной карты. Заявление подают в течение 10 рабочих дней со дня подготовки комплекта(er.md).

При ошибках форма показывает, какие поля исправить и каких документов не хватает. Заявитель может исправить данные и повторить отправку того же черновика.
