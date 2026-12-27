import { feedback } from '../views.js';
import { bindForm } from './common.js';

export function renderAuth({ main, state, api, go }) {
    const login = state.authMode === 'login';
    main.innerHTML = `<div class="welcome">
        <section class="welcome-intro">
            <h1>Миграционные услуги в личном кабинете</h1>
            <p>Подайте заявление на вид на жительство или направьте ежегодное подтверждение проживания.</p>
            <ul>
                <li>Список документов по вашей анкете</li>
                <li>История статусов и результат обращения</li>
            </ul>
        </section>
        <section class="welcome-form stack">
            <div class="segments" aria-label="Действие с учётной записью">
                <button type="button" data-mode="login" aria-pressed="${login}">Вход</button>
                <button type="button" data-mode="register" aria-pressed="${!login}">Регистрация</button>
            </div>
            <h2>${login ? 'Вход в кабинет' : 'Регистрация заявителя'}</h2>
            <form class="form-grid" id="auth-form">
                <label class="field">Номер телефона
                    <input type="tel" name="phone" autocomplete="tel" placeholder="+7 900 000-00-00" required maxlength="35">
                </label>
                <label class="field">Код подтверждения
                    <input name="smsCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
                    <small>Учебный код из СМС: 123456</small>
                </label>
                ${feedback()}
                <button class="button" type="submit">${login ? 'Войти' : 'Зарегистрироваться'}</button>
            </form>
        </section>
    </div>`;
    for (const button of main.querySelectorAll('[data-mode]')) {
        button.addEventListener('click', () => {
            state.authMode = button.dataset.mode;
            renderAuth({ main, state, api, go });
            main.querySelector('[name="phone"]').focus();
        });
    }
    bindForm(main.querySelector('#auth-form'), async data => {
        const path = login ? '/sessions' : '/accounts';
        const session = await api(path, { method: 'POST', body: Object.fromEntries(data) });
        Object.assign(state, session);
        go('home');
    });
}
