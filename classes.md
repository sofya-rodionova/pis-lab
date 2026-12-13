# Лабораторная работа № 5. Диаграмма классов «Получение вида на жительство»

```mermaid
classDiagram
    direction TB

    namespace Interface {
        class ApplicationForm {
            -int requestId
            -Date readyOn
            +submit(requestId, readyOn)
            +showResult(result)
        }

        class ApplicationController {
            +submit(requestId, readyOn) SubmissionResult
        }
    }

    namespace Services {
        class AuthService {
            +register(phone, smsCode) Account
            +login(phone, smsCode) Account
            -verifySmsCode(smsCode) boolean
        }

        class ApplicationService {
            +prepareChecklist(applicantId, questionnaire) Checklist
            +openDraft(applicantId, questionnaireId) ResidencePermitApplication
            +attachDocument(applicantId, requestId, file) Attachment
            +submit(applicantId, requestId, readyOn) SubmissionResult
        }

        class RequestService {
            +submitAnnualNotice(applicantId, noticeData) AnnualNotice
            +respondToCorrection(applicantId, requestId, changes, files)
            +getResult(applicantId, requestId) RequestResult
            +getStatusHistory(applicantId, requestId) List~StatusEvent~
            +listCompleted(applicantId) List~ServiceRequest~
        }

        class ReviewService {
            +listPending(officerId) List~ServiceRequest~
            +decideApplication(officerId, requestId, outcome, reason) ReviewResult
            +requestCorrection(officerId, requestId, instructions) CorrectionRequest
            +recordIssuance(officerId, requestId, number, issuedOn) ResidencePermit
            +acceptAnnualNotice(officerId, requestId) ReviewResult
        }
    }

    namespace Persistence {
        class AccountRepository {
            +findByPhone(phone) Account
            +save(account)
        }

        class ApplicationRepository {
            +saveQuestionnaire(questionnaire)
            +findQuestionnaire(questionnaireId, applicantId) Questionnaire
            +findDraft(requestId, applicantId) ResidencePermitApplication
            +saveDraft(draft)
            +saveSubmission(draft, statusEvent) int
        }

        class RequestRepository {
            +findById(requestId) ServiceRequest
            +findForApplicant(requestId, applicantId) ServiceRequest
            +findPermit(permitId, holderId) ResidencePermit
            +findPending() List~ServiceRequest~
            +findCompleted(applicantId) List~ServiceRequest~
            +save(request)
        }
    }

    namespace Domain {
        class Account {
            -int id
            -String phone
            -String role
            +hasRole(role) boolean
        }

        class Questionnaire {
            -int id
            -int plannedStayMonths
            -boolean hasResidencePermit
            -String applicationBasis
            -Date basisSince
            +isApplicationRouteApplicable() boolean
            +requiredDocuments() List~String~
            +preparationDeadline() Date
        }

        class ServiceRequest {
            <<abstract>>
            -int id
            -DateTime createdAt
            -DateTime submittedAt
            +currentStatus() String
            +recordStatus(status, actorId, changedAt) StatusEvent
            +addAttachment(attachment)
        }

        class ResidencePermitApplication {
            -Date documentsReadyOn
            +validateForSubmission(readyOn) ValidationErrors
            +prepareSubmission(readyOn, submittedAt) StatusEvent
            +submissionDeadline() Date
        }

        class ResidencePermit {
            -int id
            -String number
            -Date issuedOn
        }

        class AnnualNotice {
            -Date periodStart
            -Date periodEnd
            -String residenceAddress
            -Decimal incomeAmount
            +validateForSubmission() ValidationErrors
            +confirmationDeadline() Date
        }

        class Attachment {
            -int id
            -String documentType
            -String fileName
            -Binary fileContent
            -DateTime uploadedAt
        }

        class CorrectionRequest {
            -int id
            -String instructions
            -DateTime requestedAt
            -DateTime respondedAt
            +markAnswered(respondedAt)
        }

        class ReviewResult {
            -int id
            -String outcome
            -String refusalReason
            -DateTime publishedAt
        }

        class StatusEvent {
            -int id
            -String status
            -DateTime changedAt
        }
    }

    ApplicationForm ..> ApplicationController
    ApplicationController ..> ApplicationService
    ApplicationService ..> ApplicationRepository
    ApplicationRepository ..> ResidencePermitApplication
    AuthService ..> AccountRepository
    AccountRepository ..> Account
    RequestService ..> RequestRepository
    ReviewService ..> RequestRepository
    RequestRepository ..> ServiceRequest

    ServiceRequest <|-- ResidencePermitApplication
    ServiceRequest <|-- AnnualNotice
    Account "1" -- "0..*" Questionnaire : заполняет
    Account "1" -- "0..*" ServiceRequest : заявитель
    Account "1" -- "0..*" ResidencePermit : владелец
    Account "1" -- "0..*" CorrectionRequest : сотрудник
    Account "1" -- "0..*" ReviewResult : сотрудник
    Account "1" -- "0..*" StatusEvent : инициатор

    ResidencePermitApplication "0..1" --> "1" Questionnaire : основана на
    ResidencePermitApplication "0..1" -- "0..1" ResidencePermit : выдача
    AnnualNotice "0..*" --> "1" ResidencePermit : указывает
    ServiceRequest "1" *-- "0..*" Attachment : вложения
    ServiceRequest "1" *-- "0..*" CorrectionRequest : запросы
    ServiceRequest "1" *-- "0..1" ReviewResult : результат
    ServiceRequest "1" *-- "0..*" StatusEvent : история
    CorrectionRequest "0..1" -- "0..*" Attachment : файлы ответа
```

## Классы приложения

| Классы | Ответственность | Прецеденты |
| --- | --- | --- |
| `AuthService`, `AccountRepository`, `Account` | Регистрация создаёт учётную запись заявителя после проверки номера тестовым кодом `123456`. При входе сервис проверяет код и открывает сеанс с ролью существующей учётной записи. | UC-01–UC-03 |
| `Questionnaire`, `ApplicationService` | Анкета определяет применимость маршрута по планируемому сроку проживания и наличию ВНЖ. Сервис сохраняет анкету, показывает список документов и срок подготовки, открывает черновик и прикрепляет к нему файлы. | UC-04–UC-06 |
| `ApplicationForm`, `ApplicationController`, `ApplicationService`, `ApplicationRepository` | Форма передаёт `requestId` и дату готовности `readyOn`. Контроллер получает `applicantId` из сеанса. Сервис загружает черновик этого заявителя, проверяет комплект и сохраняет подачу. Если проверка находит ошибки, форма показывает поля, которые нужно исправить, и недостающие документы. | UC-05, UC-06 |
| `ReviewService`, `ReviewResult`, `CorrectionRequest`, `ResidencePermit` | Сотрудник открывает список поступивших обращений, публикует решение по заявлению, принимает уведомление или запрашивает дополнение. По одобренному заявлению сотрудник фиксирует фактическую выдачу ВНЖ, указывая номер и дату. При отказе сохраняется его причина. | UC-07, UC-08, UC-10, UC-12 |
| `RequestService`, `RequestRepository`, `AnnualNotice` | Заявитель отвечает на запрос дополнения в том же обращении. Для ежегодного уведомления сервис использует реквизиты ВНЖ заявителя из базы или сведения о ранее выданном ВНЖ, введённые в форму. Репозиторий сохраняет обращения и связанные записи. | UC-09, UC-11 |
| `ServiceRequest`, `StatusEvent`, `RequestService` | Текущий статус определяется по последней записи истории. Сервис показывает заявителю результат, реквизиты выданного ВНЖ, историю изменений и его завершённые обращения. | UC-13–UC-15 |

## Связь с моделями подачи и хранения данных

`ServiceRequest` хранит общие сведения об обращении. `ResidencePermitApplication` и `AnnualNotice` наследуют эти сведения и хранят поля своей услуги. В базе у обращения есть запись `REQUEST` и ровно одна связанная запись соответствующего вида. Анкета заявления, ВНЖ, выданный по заявлению, и ВНЖ, указанный в уведомлении, принадлежат заявителю по соответствующему обращению(er.md).

`preparationDeadline` определяет срок подготовки комплекта по дате возникновения основания `basisSince`. `submissionDeadline` отсчитывает срок подачи от даты готовности `documentsReadyOn`. `confirmationDeadline` использует дату выдачи ВНЖ `issuedOn`, чтобы определить годовщину для периода, указанного в уведомлении.

При подаче заявления `validateForSubmission` проверяет поля и документы. `prepareSubmission` устанавливает дату готовности комплекта и дату подачи и формирует `StatusEvent` со статусом «На рассмотрении». `ApplicationRepository.saveSubmission` сохраняет обе даты и событие в одной транзакции. При ответе на запрос о дополнении обращение возвращается на рассмотрение с новой записью истории(class_sequence.md).

`Checklist` содержит список документов и срок подготовки. `ValidationErrors` содержит ошибки полей и список недостающих документов. `SubmissionResult` передаёт форме номер и статус принятого обращения либо ошибки проверки. `RequestResult` объединяет опубликованный результат рассмотрения и реквизиты ВНЖ при его выдаче(use_case.md).
