import { date, escape, feedback, heading } from '../views.js';
import { bindForm } from './common.js';

export function questionnaireFields(today, value = {}, required = false) {
    return `<label class="field">Планируемый срок проживания, месяцев
        <input name="plannedStayMonths" type="number" min="0" max="1200" required value="${escape(value.plannedStayMonths ?? '')}">
    </label>
    <label class="field">Есть вид на жительство
        <select name="hasResidencePermit">
            <option value="false" ${value.hasResidencePermit ? '' : 'selected'}>Нет</option>
            <option value="true" ${value.hasResidencePermit ? 'selected' : ''}>Да</option>
        </select>
    </label>
    <label class="field wide">Основание обращения
        <input name="applicationBasis" maxlength="1000" ${required ? 'required' : ''} value="${escape(value.applicationBasis)}">
    </label>
    <label class="field">Дата возникновения основания
        <input name="basisSince" type="date" max="${today}" ${required ? 'required' : ''} value="${escape(value.basisSince)}">
    </label>`;
}

export function questionnaireData(data) {
    return {
        plannedStayMonths: Number(data.get('plannedStayMonths')),
        hasResidencePermit: data.get('hasResidencePermit') === 'true',
        applicationBasis: data.get('applicationBasis'),
        basisSince: data.get('basisSince')
    };
}

export function renderQuestionnaire({ main, state, api, go }) {
    main.innerHTML = `<div class="stack">
        ${heading('Подготовка заявления на ВНЖ', 'Ответьте на вопросы, чтобы получить список документов.', '#home')}
        <section class="panel stack"><h2>Анкета заявителя</h2>
            <form class="form-grid cols" id="questionnaire-form">
                ${questionnaireFields(state.today)}
                ${feedback()}
                <div class="actions wide"><button class="button" type="submit">Получить список документов</button></div>
            </form>
        </section>
        <section class="panel stack" id="checklist-panel" hidden></section>
    </div>`;
    bindForm(main.querySelector('#questionnaire-form'), async data => {
        const checklist = await api('/questionnaires', { method: 'POST', body: questionnaireData(data) });
        const panel = main.querySelector('#checklist-panel');
        panel.hidden = false;
        if (!checklist.applicable) {
            panel.innerHTML = `<h2>Результат анкеты</h2><p class="notice">Этот маршрут доступен, если вы планируете проживать в РФ дольше ${state.rules.stayThresholdMonths} мес. и у вас ещё нет ВНЖ.</p>`;
            return;
        }
        panel.innerHTML = `<h2>Документы для подачи</h2>
            <ul class="checklist">${checklist.requiredDocuments.map(type => `<li>${escape(state.documentLabels[type] ?? type)}</li>`).join('')}</ul>
            <p class="notice">Подготовьте комплект до ${date(checklist.preparationDeadline)}. Срок отсчитывается от даты возникновения основания.</p>
            <form id="open-draft" class="form-grid">${feedback()}
                <div class="actions"><button class="button" type="submit">Перейти к заявлению</button></div>
            </form>`;
        const form = main.querySelector('#questionnaire-form');
        form.addEventListener('input', () => { panel.hidden = true; }, { once: true });
        bindForm(panel.querySelector('#open-draft'), async () => {
            const draft = await api('/applications', { method: 'POST', body: { questionnaireId: checklist.questionnaireId } });
            go('request-' + draft.id);
        });
    });
}
