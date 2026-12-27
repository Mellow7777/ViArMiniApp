(() => {
    'use strict';
    const build = (tag, text, className) => {
        const el = document.createElement(tag);
        if (text !== undefined) el.textContent = text;
        if (className) el.className = className;
        return el;
    };
    const button = (text, fn, cls) => {
        const el = build('button', text, cls);
        el.type = 'button';
        el.addEventListener('click', fn);
        return el;
    };
    const api = async (path, signal) => {
        const r = await fetch(API_BASE_URL + path, {
            headers: { 'X-Telegram-Init-Data': window.Telegram?.WebApp?.initData || '' },
            cache: 'no-store', signal
        });
        if (!r.ok) throw new Error(r.status === 403 || r.status === 401 ? 'Немає доступу' : 'Помилка API: ' + r.status);
        return r.json();
    };
    const names = new Map([...RETURN_REASON_OPTIONS, ['unspecified', 'Не вказано']]);
    const fmt = n => Number(n || 0).toLocaleString('uk-UA', { maximumFractionDigits: 3 });
    const when = value => {
        const d = new Date(value);
        return Number.isNaN(+d) ? value : new Intl.DateTimeFormat('uk-UA', {
            timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        }).format(d);
    };
    const select = (options, value, labelText) => {
        const l = build('label', undefined, 'returns-filter');
        l.append(build('span', labelText));
        const s = build('select');
        for (const [v, n] of options) s.add(new Option(n, v));
        s.value = value;
        l.append(s);
        return { label: l, control: s };
    };

    let current;
    function open() {
        if (current) return;
        const panel = build('section', undefined, 'returns-panel');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true');
        panel.setAttribute('aria-label', 'Журнал повернень');
        current = panel;
        const previousFocus = document.activeElement;
        let controller, revision = 0, searchTimer, offset = 0;
        const close = () => {
            controller?.abort();
            clearTimeout(searchTimer);
            document.removeEventListener('keydown', keyHandler);
            panel.remove();
            document.body.classList.remove('returns-open');
            current = null;
            previousFocus?.focus();
        };
        const keyHandler = e => { if (e.key === 'Escape') close(); };
        document.addEventListener('keydown', keyHandler);
        const header = build('header');
        const back = button('← Назад', close, 'returns-back');
        header.append(back, build('h2', 'Повернення'), build('p', 'Заявлені повернення · з моменту запуску їх обліку, без підтвердження складом'));
        if(window.ViArHistory1C) header.append(button('Історія 1С →',()=>{close();window.ViArHistory1C.open();}));
        const filters = build('div', undefined, 'returns-filters');
        const days = select([['7','7 днів'],['30','30 днів'],['60','60 днів'],['90','90 днів'],['365','365 днів']], '30', 'Період');
        const reason = select([['','Усі причини'], ...names], '', 'Причина');
        const search = build('input');
        search.type = 'search'; search.placeholder = 'Точка, товар, артикул, ТП'; search.maxLength = 160;
        search.setAttribute('aria-label', 'Пошук повернень');
        filters.append(days.label, reason.label, search);
        const dimension = select([['','Журнал'],['rep','За торговими'],['shop','За точками'],['product','За товарами'],['reason','За причинами']], '', 'Перегляд');
        filters.append(dimension.label);
        header.append(filters);
        const body = build('div', undefined, 'returns-body');
        const totals = build('div', undefined, 'returns-totals');
        const status = build('p', '', 'returns-status');
        status.setAttribute('role','status');
        const list = build('div', undefined, 'returns-list');
        const paging = build('div', undefined, 'returns-paging');
        const previous = button('← Назад', () => load(Math.max(0, offset - 50)));
        const next = button('Далі →', () => load(offset + 50));
        const pageLabel = build('span');
        paging.append(previous, pageLabel, next);
        paging.hidden = true;
        body.append(totals, status, list, paging);
        panel.append(header, body);
        document.body.classList.add('returns-open');
        document.body.append(panel);
        back.focus();

        function stat(name, value) {
            const box = build('div', undefined, 'returns-stat');
            box.append(build('strong', value), build('span', name));
            return box;
        }
        function row(r) {
            const card = build('article', undefined, 'returns-card');
            const top = build('div', undefined, 'returns-card-top');
            top.append(build('span', when(r.createdAt), 'returns-date'), build('span', 'Заявлено', 'returns-badge'));
            const reasonBadge = build('div', names.get(r.reason) || 'Не вказано', 'returns-reason-badge');
            if (r.reason === 'expired' || r.reason === 'quality') reasonBadge.classList.add('returns-danger');
            card.append(top, build('h3', r.productName || r.article || 'Товар'), build('p', 'Артикул: ' + (r.article || '—')), 
                build('strong', fmt(r.quantity) + ' ' + r.unit, 'returns-quantity'), reasonBadge,
                build('div', r.shopName + (r.shopAddress ? ' · ' + r.shopAddress : ''), 'returns-shop'),
                build('p', (r.representativeName || 'ТП не вказаний') + ' · ' + r.invoiceForm),
                build('p', '№ ' + r.orderId));
            if (r.comment) card.append(build('p', r.comment, 'returns-comment'));
            return card;
        }
        function groupRow(r) {
            const card=build('article',undefined,'returns-card returns-group');
            card.append(build('h3',r.name||r.key),build('p',dimension.control.value==='product'?'Арт. '+r.key:
                dimension.control.value==='shop'?'ID '+r.key:''),build('div',fmt(r.orderCount)+' заявок · '+fmt(r.lineCount)+' позицій','returns-date'));
            const units=build('div',undefined,'returns-group-units');
            units.append(stat('Кілограми',fmt(r.kg)+' кг'),stat('Штуки',fmt(r.pcs)+' шт'));
            card.append(units);return card;
        }
        async function load(pageOffset = 0) {
            controller?.abort();
            controller = new AbortController();
            const request = controller;
            const seq = ++revision;
            const timeout = setTimeout(() => request.abort(), 15000);
            status.textContent = 'Завантаження…';
            totals.replaceChildren(); list.replaceChildren(); paging.hidden = true;
            try {
                const params = new URLSearchParams({
                    days: days.control.value, reason: reason.control.value,
                    search: search.value.trim(), offset: String(pageOffset), group: dimension.control.value
                });
                const data = await api('/api/returns/history?' + params, request.signal);
                if (seq !== revision || current !== panel) return;
                offset = pageOffset;
                totals.replaceChildren(
                    stat('Заявок', fmt(data.orderCount)),
                    stat('Позицій', fmt(data.lineCount)),
                    stat('Кілограми', fmt(data.kg) + ' кг'),
                    stat('Штуки', fmt(data.pcs) + ' шт')
                );
                const grouped=!!dimension.control.value;
                const rows=grouped?(data.groups||[]):(data.rows||[]);
                if (!rows.length) status.textContent = 'За цими фільтрами повернень немає.';
                else status.textContent = grouped?'За кількістю позицій · заявлені повернення, не фінансові втрати.':'Повернення від нових до старих';
                list.replaceChildren(...rows.map(grouped?groupRow:row));
                pageLabel.textContent = rows.length ? (offset + 1) + '–' + (offset + rows.length)+(grouped?' / '+data.groupCount:'') : '0';
                previous.disabled = offset === 0; next.disabled = !data.hasMore;
                paging.hidden = offset === 0 && !data.hasMore;
                body.scrollTop = 0;
            } catch (e) {
                if (seq !== revision || current !== panel) return;
                status.textContent = e.name === 'AbortError' ? 'Час очікування вичерпано' : e.message;
                list.append(button('Повторити', () => load(pageOffset)));
            } finally { clearTimeout(timeout); }
        }
        const filterChanged = () => { clearTimeout(searchTimer); load(0); };
        days.control.addEventListener('change', filterChanged);
        reason.control.addEventListener('change', filterChanged);
        dimension.control.addEventListener('change',filterChanged);
        search.addEventListener('input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => load(0), 280);
        });
        load();
    }

    // Match the existing team access policy. The server verifies it again.
    const init = window.Telegram?.WebApp?.initData;
    if (!init) return;
    const links = [];
    for (const [selector, id] of [['#crmHome .crm-home-links', 'returnsHomeLink'], ['#crmMenu', 'returnsMenuLink']]) {
        const parent = document.querySelector(selector);
        if (!parent || document.getElementById(id)) continue;
        const link = button('↩ Повернення →', open);
        link.id = id; link.hidden = true; parent.append(link); links.push(link);
    }
    async function refreshAccess() {
        try {
            const access = await api('/api/team/access');
            for (const link of links) link.hidden = !access.manager;
            if (!access.manager && current) current.querySelector('.returns-back')?.click();
        } catch {
            for (const link of links) link.hidden = true;
        }
    }
    refreshAccess();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshAccess(); });
})();
