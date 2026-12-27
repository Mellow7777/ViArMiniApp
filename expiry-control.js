(() => {
    'use strict';
    const tg = window.Telegram?.WebApp;
    if (!tg?.initData) return;

    const el = (tag, text, cls) => {
        const node = document.createElement(tag);
        if (text !== undefined && text !== null) node.textContent = String(text);
        if (cls) node.className = cls;
        return node;
    };
    const btn = (text, action, cls = '') => {
        const b = el('button', text, cls); b.type = 'button'; b.addEventListener('click', action); return b;
    };
    const fmt = number => Number(number || 0).toLocaleString('uk-UA', { maximumFractionDigits: 3 });
    const date = value => {
        if (!value) return '—';
        const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m) return m[3] + '.' + m[2] + '.' + m[1];
        const d = new Date(value);
        return Number.isNaN(+d) ? '—' : new Intl.DateTimeFormat('uk-UA', {
            timeZone: 'Europe/Kyiv', day: '2-digit', month: '2-digit', year: 'numeric'
        }).format(d);
    };
    const api = async (path, method = 'GET', data) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 18000);
        try {
            const response = await fetch(API_BASE_URL + '/api/expiry/' + path, {
                method, cache: 'no-store', signal: controller.signal,
                headers: { 'X-Telegram-Init-Data': tg.initData, 'Content-Type': 'application/json' },
                ...(data !== undefined ? {body: JSON.stringify(data)} : {})
            });
            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                const error = new Error(err.message || (response.status === 403 ? 'Немає доступу' : 'Помилка API: ' + response.status));
                error.status = response.status; throw error;
            }
            return response.json();
        } finally { clearTimeout(timer); }
    };
    const stateText = {
        unmapped: 'Немає однозначного коду 1С',
        no_settings: 'Спочатку налаштуйте терміни товарів',
        no_history: 'Немає зібраних поставок у періоді контролю',
        ok: 'Немає позицій, що потребують уваги'
    };
    let access, accessPromise, panel, body, header, footer, prevFocus, seq = 0, screen = '', busy = false;
    let dashboardDispose=null;
    let currentShopId, currentOverview = null, selectedShop = null, selectedRevision = 0, routeRevision = 0;
    const allowed = () => !!(access?.manager || access?.planning);
    const getAccess = () => accessPromise || (accessPromise = fetch(API_BASE_URL + '/api/team/access', {
        headers: {'X-Telegram-Init-Data':tg.initData},cache:'no-store'
    }).then(r => { if (!r.ok) throw Error('access'); return r.json(); })
      .then(x => (access = x)).catch(() => null).finally(() => {accessPromise = null;}));

    function showNotice(text, error = false) {
        if (typeof showToast === 'function') showToast(text, error ? 'error' : 'success');
    }
    function closePanel() {
        if (busy) return;
        dashboardDispose?.();dashboardDispose=null;
        seq++; panel?.remove(); panel = body = header = footer = null;
        currentShopId = null; screen = ''; document.body.classList.remove('expiry-open');
        document.removeEventListener('keydown', escapeHandler);
        prevFocus?.focus();
    }
    function escapeHandler(event) { if (event.key === 'Escape' && panel) closePanel(); }
    function ensurePanel() {
        if (panel) return;
        prevFocus = document.activeElement;
        panel = el('section',null,'expiry-panel');
        panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true');
        header = el('header'); body = el('main'); footer = el('footer');
        footer.hidden = true;
        panel.append(header,body,footer); document.body.append(panel);
        document.body.classList.add('expiry-open');
        document.addEventListener('keydown',escapeHandler);
    }
    function startScreen(name,title,subtitle,back) {
        dashboardDispose?.();dashboardDispose=null;
        ensurePanel();
        const id = ++seq; screen = name; currentShopId = null;
        panel.classList.toggle('expiry-dashboard',name==='dashboard');
        panel.setAttribute('aria-label',title);
        const top = el('div',null,'expiry-heading');
        top.append(btn(back ? '← Назад' : '← Закрити',() => { if(!busy) (back || closePanel)(); },'expiry-back'),el('h2',title));
        header.replaceChildren(top);
        if (subtitle) header.append(el('p',subtitle,'expiry-subtitle'));
        footer.replaceChildren(); footer.hidden = true;
        body.replaceChildren(el('p','Завантаження…','expiry-note')); body.scrollTop = 0;
        return id;
    }
    function errorScreen(id,error,retry) {
        if (id !== seq || !body) return;
        body.replaceChildren(el('p',error.name === 'AbortError' ? 'Час очікування вичерпано' : error.message,'expiry-error'),
            btn('Повторити',retry,'expiry-primary'));
    }
    function stat(label, value, cls = '') {
        const s = el('div',null,'expiry-stat '+cls); s.append(el('strong',fmt(value)),el('span',label)); return s;
    }
    function badge(text, cls = '') { return el('span',text,'expiry-badge '+cls); }
    const daysText = n => n === null || n === undefined ? '' : n < 0 ? 'Минуло '+Math.abs(n)+' дн.' : n === 0 ? 'Дата сьогодні' : 'Залишилося '+n+' дн.';
    function historyEvidence(item){
        const h=item?.history1C;
        if(!h)return null;
        const repeat=h.level==='repeat',returned=h.level==='returned';
        const box=el('div',null,'expiry-history-evidence'+(repeat?' repeat':''));
        const top=el('div',null,'expiry-history-head');
        top.append(el('strong','Історія 1С'),
            badge(repeat?'Повторні повернення':returned?'Є повернення':h.level==='no_returns'?'У звітах без повернень':'Потребує уточнення',repeat||returned?'amber':''));
        box.append(top,el('p','Реалізовано '+fmt(h.sold)+' '+h.unit+' · '+fmt(h.saleDocs)+' док.'),
            el('p','Повернено '+fmt(h.returned)+' '+h.unit+' · '+fmt(h.returnDocs)+' док.'));
        if(h.returnRatio!==null&&h.returnRatio!==undefined)box.append(el('small','Повернення / реалізація за період: '+fmt(h.returnRatio)+'%'));
        box.append(el('small',date(h.from)+' — '+date(h.to)+' · завантажено звіти за '+fmt(h.coveredDays)+' із '+fmt(h.windowDays)+' днів'));
        if(h.invalidRows)box.append(el('small','Не враховано '+fmt(h.invalidRows)+' рядків через одиниці / дробові шт.'));
        if(h.warningReason)box.append(el('strong','⚠ Проблемний товар на цій точці','expiry-warning-label'));
        if(repeat)box.append(el('small','Вищий пріоритет серед перевірок з однаковою терміновістю.'));
        box.append(el('small','Історія не підтверджує фактичний залишок або продаж покупцям магазину.'));
        return box;
    }
    function countText(data) {
        const parts = [];
        const warnings=data.returnWarningCount??data.returnWarnings?.length??0;
        if(warnings)parts.push('Проблемні товари: '+fmt(warnings));
        if(data.state!=='ok')return [...parts,stateText[data.state]||'Немає даних'].join(' · ');
        if (data.dueCount) parts.push('Перевірити: '+data.dueCount);
        if (data.confirmedCount) parts.push('Підтверджений ризик: '+data.confirmedCount);
        if (data.historyRepeatCount) parts.push('Повторні 1С: '+data.historyRepeatCount);
        if (data.checkedTodayCount) parts.push('Перевірено сьогодні: '+data.checkedTodayCount);
        return parts.join(' · ') || 'Зараз перевірка не потрібна';
    }
    function shopButton(data, back) {
        const b = btn('',() => openShop(data.shopId,back),'expiry-shop-row');
        const left = el('div',null,'expiry-shop-title');
        left.append(el('strong',data.name),el('small',data.address),el('span',countText(data),'expiry-note'));
        const right = el('div',null,'expiry-shop-score');
        if (data.dueCount) right.append(badge(String(data.dueCount),data.criticalCount ? 'red' : 'amber'));
        if (data.confirmedCount) right.append(badge('Ризик '+data.confirmedCount,'red'));
        if(data.returnWarningCount)right.append(badge('Повернення '+fmt(data.returnWarningCount),'amber'));
        right.append(el('span','›','expiry-arrow')); b.append(left,right); return b;
    }

    async function openOverview() {
        if (busy) return;
        const id = startScreen('overview','Контроль термінів',access?.manager ? 'Усі активні торгові точки' : 'Мій маршрут на сьогодні',access?.manager?openDashboard:undefined);
        try {
            const data = await api('overview'); if (id !== seq) return;
            currentOverview = data;
            const shops = data.shops || [];
            const totals = el('div',null,'expiry-stats');
            totals.append(stat('Точок для перевірки',shops.filter(s=>s.dueCount>0).length),
                stat('Товарів перевірити',shops.reduce((a,s)=>a+s.dueCount,0),'amber'),
                stat('Підтверджений ризик',shops.reduce((a,s)=>a+s.confirmedCount,0),'red'),
                stat('Перевірено сьогодні',shops.reduce((a,s)=>a+(s.checkedTodayCount||0),0)));
            const search = el('input'); search.type='search'; search.placeholder='Пошук торгової точки';
            const filter = el('div',null,'expiry-tabs expiry-tabs-five');
            let mode = 'due', limit = 80;
            const list = el('div',null,'expiry-list');
            const render = () => {
                const term = search.value.trim().toLowerCase();
                const filtered = shops.filter(s => (mode==='all'||mode==='due'&&(s.dueCount>0||s.returnWarningCount>0||s.confirmedCount>0)||mode==='risk'&&s.confirmedCount>0||mode==='checked'&&s.checkedTodayCount>0||mode==='warnings'&&s.returnWarningCount>0)
                    && (s.name+' '+s.address+' '+s.shopId).toLowerCase().includes(term));
                list.replaceChildren();
                if (!filtered.length) list.append(el('p',mode==='all'?'Немає точок за цим пошуком.':'Немає точок за цим фільтром.','expiry-empty'));
                for (const s of filtered.slice(0,limit)) list.append(shopButton(s,openOverview));
                if (filtered.length>limit) list.append(btn('Показати ще',()=>{limit+=80;render();},'expiry-primary'));
                for (const b of filter.children) b.classList.toggle('active',b.dataset.mode===mode);
            };
            for (const [v,label] of [['due','Потрібна увага'],['risk','Ризик'],['warnings','Повернення'],['checked','Перевірено'],['all','Усі точки']]) {
                const b=btn(label,()=>{mode=v;limit=80;render();}); b.dataset.mode=v; filter.append(b);
            }
            search.oninput = () => { limit=80;render(); };
            body.replaceChildren(totals);
            const warningTotal=shops.reduce((n,s)=>n+(s.returnWarningCount||0),0);
            if(warningTotal)body.append(btn('⚠ Проблемні товари на маршруті · '+fmt(warningTotal),()=>{mode='warnings';limit=80;render();},'expiry-warning-toggle'));
            const management=el('div',null,'expiry-management');
            if (data.manager) management.append(btn('Контроль команди →',openTeam,'expiry-primary'));
            management.append(btn(data.manager?'Погодження дій →':'Дії на моїх точках →',()=>openActions(null,openOverview),'expiry-primary'));
            if (data.manager) management.append(btn('Налаштування термінів →',()=>openSettings(openOverview),'expiry-secondary'));
            body.append(management);
            if (shops.some(s=>s.state==='no_settings')) body.append(el('p','Контроль ще не налаштовано. Після призначення термінів з’явиться список товарів.','expiry-notice'));
            if (!shops.length) body.append(el('p',data.manager?'У довіднику немає активних точок.':'На сьогодні немає точок у маршруті.','expiry-note'));
            body.append(filter,search,list); render();
            body.append(el('p','Оцінка строків за зібраними замовленнями. Це не дані каси або фактичного залишку.','expiry-note'));
        } catch (error) { errorScreen(id,error,openOverview); }
    }

    function warningCard(w,shopLabel=null){
        const h=w.history1C;
        const card=el('article',null,'expiry-return-alert');
        const top=el('div',null,'expiry-return-alert-top');
        const heading=el('div');heading.append(el('h3',w.productName),el('small','Арт. '+w.article));
        top.append(heading,badge(h.warningReason==='volume'?'Великий обсяг':'Висока частка','red'));
        card.append(top);
        if(shopLabel)card.append(el('strong',shopLabel,'expiry-warning-shop'));
        const grid=el('div',null,'expiry-return-alert-grid');
        for(const [label,value] of [['Повернено',fmt(h.returned)+' '+h.unit],['Реалізовано',fmt(h.sold)+' '+h.unit],
            ['Повернення / реалізація',h.returnRatio==null?'—':fmt(h.returnRatio)+'%'],['Документів повернення',fmt(h.returnDocs)]]){
            const box=el('div');box.append(el('small',label),el('strong',value));grid.append(box);
        }
        card.append(grid,el('small','Звіти за '+fmt(h.coveredDays)+' із '+fmt(h.windowDays)+' днів · '+date(h.from)+' — '+date(h.to)));
        if(h.invalidRows)card.append(el('small','Не враховано рядків з одиницями: '+fmt(h.invalidRows)));
        card.append(el('p','Уточніть залишок та попит перед новою поставкою. За потреби зменште кількість.','expiry-return-advice'));
        if(w.hasOpenCheck)card.append(badge('Є відкрита перевірка','amber'));
        if(w.confirmedRisk)card.append(badge('Є підтверджений ризик','red'));
        return card;
    }
    async function openShop(id, back, focusArticle=null, focusWarning=false) {
        if (busy) return;
        const ticket=startScreen('shop','Контроль точки','Перевірки термінів та проблемні товари.',back);
        currentShopId = id;
        try {
            const data=await api('shop/'+id); if (ticket!==seq) return;
            body.replaceChildren();
            const title=el('section',null,'expiry-shop-hero');
            title.append(el('h3',data.name),el('p',data.address),el('strong',countText(data)));
            body.append(title,btn('Дії щодо залишків →',()=>openActions(id,()=>openShop(id,back,focusArticle,focusWarning)),'expiry-secondary'));
            const warnings=data.returnWarnings||[];
            let warningTarget=null;
            if(warnings.length){
                const section=el('section',null,'expiry-warning-section');
                const list=el('div',null,'expiry-warning-shop-list');
                const showFocused=!!focusArticle&&(focusWarning||!data.items?.some(x=>x.article===focusArticle));
                list.hidden=!showFocused;
                const toggle=btn('⚠ Проблемні товари · '+fmt(warnings.length)+(list.hidden?' ▾':' ▴'),()=>{
                    list.hidden=!list.hidden;toggle.textContent='⚠ Проблемні товари · '+fmt(warnings.length)+(list.hidden?' ▾':' ▴');
                    toggle.setAttribute('aria-expanded',String(!list.hidden));
                },'expiry-warning-toggle');toggle.setAttribute('aria-expanded',String(!list.hidden));
                const ordered=warnings.slice().sort((a,b)=>Number(b.article===focusArticle)-Number(a.article===focusArticle));
                let limit=5;
                const render=()=>{
                    list.replaceChildren();
                    for(const w of ordered.slice(0,limit)){
                        const card=warningCard(w);if(showFocused&&w.article===focusArticle){warningTarget=card;card.classList.add('expiry-focus');}
                        list.append(card);
                    }
                    if(ordered.length>limit)list.append(btn('Показати ще',()=>{limit+=10;render();},'expiry-secondary'));
                };render();section.append(toggle,list);body.append(section);
            }
            if (data.state!=='ok') {
                body.append(el('p',stateText[data.state]||'Немає даних','expiry-notice'));
                if (data.state==='no_settings' && access?.manager) body.append(btn('Налаштувати терміни',()=>openSettings(()=>openShop(id,back,focusArticle)),'expiry-primary'));
            }
            if (!data.items?.length && data.state==='ok') {
                body.append(el('p','Зараз немає товарів для перевірки за наявними даними. Нові поставки будуть відібрані при наближенні розрахункового терміну.','expiry-empty'));
            }
            let openForm = null, focusCard = null;
            const submit = async (item,quantity,unit,expiryDate,button) => {
                if (busy || ticket!==seq) return;
                busy=true;button.disabled=true;
                try {
                    await api('shop/'+id+'/check','POST',{
                        article:item.article, expectedVersion:item.expectedVersion, dueThroughItemId:item.dueThroughItemId,
                        quantity,unit,expiryDate
                    });
                    showNotice('Перевірку збережено');
                    busy=false;
                    refreshBadges(id);
                    if (ticket===seq) await openShop(id,back,focusArticle);
                } catch(error) {
                    busy=false;button.disabled=false;
                    showNotice(error.message,true);
                    if (error.status===409 && ticket===seq) await openShop(id,back,focusArticle);
                } finally { busy=false; }
            };
            for (const item of data.items||[]) {
                const card=el('article',null,'expiry-item');
                if(item.article===focusArticle){focusCard=card;card.classList.add('expiry-focus');}
                const top=el('div',null,'expiry-item-top');
                const left=el('div'); left.append(el('h3',item.productName),el('p','Арт. '+item.article,'expiry-note'));
                const urgent=item.daysLeft<=item.criticalDays;
                top.append(left,badge(item.needsCheck?'Потрібна перевірка':'Перевірено сьогодні',urgent?'red':'amber'));
                card.append(top);
                if (item.estimatedExpiry) {
                    const part=el('div',null,'expiry-estimate');
                    const assembledLabel=[[item.assembledKg,'кг'],[item.assembledPcs,'шт']].filter(([n])=>n>0).map(([n,u])=>fmt(n)+' '+u).join(' + ') || 'одиницю не вказано';
                    part.append(el('strong','Розрахункова дата: '+date(item.estimatedExpiry)),
                        el('p',daysText(item.estimatedDaysLeft)),
                        el('p','Збірка: '+date(item.assembledDate)+' · зібрано за відібраними поставками: '+
                            assembledLabel),
                        el('small','Це не залишок на точці. Перевірте товар та дату на упаковці.'));
                    card.append(part);
                }
                if (item.observation) {
                    const obs=item.observation, checked=el('div',null,'expiry-observation'+(item.confirmedRisk?' risk':''));
                    checked.append(el('strong','Остання перевірка · '+date(obs.checkedAt)),
                        el('p',obs.quantity===0?'Товару не було':'Загальний залишок: '+fmt(obs.quantity)+' '+obs.unit));
                    if (obs.quantity>0) checked.append(el('p','Найраніший фактичний термін: '+date(obs.expiryDate)),el('p',daysText(item.actualDaysLeft)));
                    if(obs.checkedByName) checked.append(el('small','Перевірив: '+obs.checkedByName));
                    if(item.confirmedRisk)checked.append(badge('Підтверджений ризик','red'));
                    card.append(checked);
                }
                const evidence=historyEvidence(item);if(evidence)card.append(evidence);
                const form=el('form',null,'expiry-check-form');form.hidden=true;
                const qty=el('input'); qty.type='number';qty.min='0.001';qty.max='100000';qty.step='0.001';qty.inputMode='decimal';qty.placeholder='0,000';qty.required=true;
                const unit=el('select');for(const u of ['кг','шт']){const o=el('option',u);o.value=u;unit.append(o);}unit.value=item.suggestedUnit;
                const syncUnit=()=>{qty.step=unit.value==='шт'?'1':'0.001';qty.min=qty.step;qty.inputMode=unit.value==='шт'?'numeric':'decimal';};unit.onchange=syncUnit;syncUnit();
                const expiration=el('input');expiration.type='date';expiration.required=true;
                const qtyLabel=el('label','Загальний фактичний залишок');const qtyRow=el('div',null,'expiry-qty-row');qtyRow.append(qty,unit);qtyLabel.append(qtyRow);
                const dateLabel=el('label','Найраніший термін з усіх упаковок');dateLabel.append(expiration);
                const submitBtn=el('button','Зберегти перевірку','expiry-primary');submitBtn.type='submit';
                const inlineError=el('p','','expiry-error');inlineError.setAttribute('role','alert');
                form.append(qtyLabel,dateLabel,el('p','Якщо частина товару має іншу дату, введіть найранішу. Не використовуйте розрахункову дату замість етикетки.','expiry-note'),inlineError,submitBtn);
                form.onsubmit=e=>{
                    e.preventDefault();
                    const q=Number(qty.value);
                    if(!qty.value||!Number.isFinite(q)||q<=0||q>100000||unit.value==='шт'&&!Number.isInteger(q)||!expiration.value){
                        inlineError.textContent='Вкажіть кількість та фактичну дату.';return;
                    }
                    inlineError.textContent='';submit(item,q,unit.value,expiration.value,submitBtn);
                };
                const actions=el('div',null,'expiry-check-actions');
                const absent=btn('Товару немає',()=>{
                    if(!busy && confirm('Підтверджуєте, що цього товару на точці немає?')) submit(item,0,item.suggestedUnit,null,absent);
                },'expiry-secondary');
                const present=btn('Залишок є',()=>{
                    if(busy)return;
                    if(openForm && openForm!==form) openForm.hidden=true;
                    form.hidden=!form.hidden;openForm=form.hidden?null:form;if(!form.hidden)qty.focus();
                },'expiry-primary');
                actions.append(absent,present);card.append(actions,form);
                if(item.confirmedRisk && item.observation?.quantity>0){
                    if(!item.needsCheck || date(item.observation.checkedAt)===date(new Date().toISOString()))
                        card.append(btn('Запропонувати дію →',()=>openActionForm(id,item,()=>openShop(id,back,focusArticle)),'expiry-action-link'));
                    else card.append(el('p','Для нової пропозиції оновіть перевірку сьогодні.','expiry-note'));
                }
                body.append(card);
            }
            const displayed=new Set((data.items||[]).map(x=>x.article));
            const completed=(data.checkedToday||[]).filter(x=>!displayed.has(x.article));
            if(completed.length){
                body.append(el('h3','Перевірено сьогодні'));
                for(const x of completed){
                    const card=el('article',null,'expiry-item expiry-done');
                    if(x.article===focusArticle){focusCard=card;card.classList.add('expiry-focus');}
                    const ob=x.observation;
                    card.append(el('strong',x.productName),badge(ob.quantity===0?'Товару немає':'Перевірено','green'),
                        el('p',ob.quantity===0?'Залишок 0':fmt(ob.quantity)+' '+ob.unit+' · до '+date(ob.expiryDate)));
                    if(ob.checkedByName)card.append(el('p','Перевірив: '+ob.checkedByName));
                    body.append(card);
                }
            }
            const target=focusWarning?warningTarget??focusCard:focusCard??warningTarget;
            if(target)setTimeout(()=>{if(ticket===seq)target.scrollIntoView?.({block:'start'});},0);
            if (data.items?.length) body.append(el('p','Статистика 1С допомагає визначити черговість. Відсутність повернень не скасовує перевірку. Якщо перевірити не вдалося, залиште позицію без підтвердження.','expiry-note'));
        } catch(error) { errorScreen(ticket,error,()=>openShop(id,back,focusArticle)); }
    }

    const actionLabels={discount:'Знижка',transfer:'Переміщення',withdraw:'Вилучення / повернення'};
    const actionStatuses={proposed:'Очікує погодження',approved:'Погоджено',rejected:'Відхилено',done:'Виконання заявлено',cancelled:'Скасовано'};

    // The manager works in one panel. Existing detail/settings/history screens are reused.
    const defaultDashboard=()=>({view:'risk',riskMode:'all',actionMode:'all',rep:0,day:0,riskSearch:'',warningSearch:'',actionSearch:'',offset:0,showRoute:false});
    let dashboard=defaultDashboard();
    function openExpiryEntry(){
        if(busy)return;
        if(access?.manager){dashboard=defaultDashboard();return openDashboard();}
        return openOverview();
    }
    const weekNames=['Сьогодні','Понеділок','Вівторок','Середа','Четвер','П’ятниця'];
    const dashModeLabels={all:'Усі',due:'Перевірити',confirmed:'Підтверджені',critical:'Критичні',history1c:'Повторні 1С',proposed:'Очікують',approved:'Погоджені'};
    function dashMetric(label,value,detail,tone,click){
        const b=btn('',click,'expiry-dash-metric '+tone);
        const top=el('span',label,'expiry-dash-label');
        b.append(top,el('strong',fmt(value)),el('small',detail));
        return b;
    }
    async function openDashboard(){
        if(busy||!access?.manager)return;
        const ticket=startScreen('dashboard','Контроль повернень','',undefined);
        const heading=header.querySelector('.expiry-heading');
        heading.classList.add('expiry-dash-heading');
        const refresh=btn('↻ Оновити',()=>load(),'expiry-dash-refresh');heading.append(refresh);
        const nav=el('div',null,'expiry-dash-nav');
        const dateLine=el('p','Завантаження…','expiry-dash-date');
        header.append(dateLine,nav);
        const overview=el('section',null,'expiry-dash-overview');
        const controls=el('section',null,'expiry-dash-controls');
        const status=el('p','','expiry-dash-status');status.setAttribute('role','status');
        const list=el('div',null,'expiry-dash-list');
        const paging=el('div',null,'expiry-dash-paging');paging.hidden=true;
        body.replaceChildren(overview,controls,status,list,paging);
        let request=0,timer,repSelect=null,modeButtons=[],last=null,abort=null;
        dashboardDispose=()=>{clearTimeout(timer);abort?.abort();};
        const tabNames={risk:'Перевірки',warnings:'Проблемні товари',team:'Команда',actions:'Дії'};
        const tabs={};
        for(const key of ['risk','warnings','team','actions']){
            const b=btn(tabNames[key],()=>switchView(key));b.dataset.mode=key;nav.append(b);tabs[key]=b;
        }
        const searchKey=()=>dashboard.view==='actions'?'actionSearch':dashboard.view==='warnings'?'warningSearch':'riskSearch';
        const modeKey=()=>dashboard.view==='actions'?'actionMode':'riskMode';
        const selectField=(label,options,value,change)=>{
            const wrap=el('label',label),select=el('select');
            for(const [v,name] of options){const o=el('option',name);o.value=String(v);select.append(o);}
            select.value=String(value);select.onchange=()=>change(select.value);wrap.append(select);return {wrap,select};
        };
        const syncTabs=()=>{
            for(const [key,b] of Object.entries(tabs)){
                b.classList.toggle('active',dashboard.view===key);
                b.setAttribute('aria-pressed',String(dashboard.view===key));
            }
        };
        function switchView(view,mode){
            if(busy||ticket!==seq)return;
            dashboard.view=view;dashboard.offset=0;
            if(mode)dashboard[modeKey()]=mode;
            clearTimeout(timer);body.scrollTop=0;
            overview.replaceChildren();syncTabs();buildControls();load();
        }
        function fillReps(reps){
            if(!repSelect)return;
            repSelect.replaceChildren();
            const options=[[0,'Усі ТП та точки'],[-1,'Поза обраними маршрутами'],...(reps||[]).map(x=>[x.telegramId,x.name])];
            if(!reps&&dashboard.rep>0)options.push([dashboard.rep,'Обраний ТП']);
            for(const [id,name] of options){const o=el('option',name);o.value=String(id);repSelect.append(o);}
            repSelect.value=String(dashboard.rep);
            if(reps&&dashboard.rep>0&&!reps.some(x=>Number(x.telegramId)===dashboard.rep)){dashboard.rep=0;repSelect.value='0';return true;}
            return false;
        }
        function syncModes(){
            for(const b of modeButtons){
                const current=dashboard[modeKey()]===b.dataset.mode;
                b.classList.toggle('active',current);b.setAttribute('aria-pressed',String(current));
            }
        }
        function buildControls(){
            controls.replaceChildren();repSelect=null;modeButtons=[];
            if(dashboard.view==='risk'||dashboard.view==='team'){
                const row=el('div',null,'expiry-dash-filterrow');
                const d=selectField('Маршрут',weekNames.map((n,i)=>[i,n]),dashboard.day,v=>{
                    dashboard.day=Number(v);dashboard.offset=0;load();
                });
                row.append(d.wrap);
                if(dashboard.view==='risk'){
                    const p=selectField('Торговий',[[0,'Усі ТП та точки']],dashboard.rep,v=>{
                        dashboard.rep=Number(v);dashboard.offset=0;load();
                    });
                    repSelect=p.select;row.append(p.wrap);fillReps(last?.team??null);
                }else row.classList.add('one');
                if(dashboard.view==='risk'){
                    row.hidden=!dashboard.showRoute&&!dashboard.rep&&!dashboard.day;
                    const toggle=btn('Маршрут і торговий '+(row.hidden?'▾':'▴'),()=>{
                        row.hidden=!row.hidden;dashboard.showRoute=!row.hidden;toggle.textContent='Маршрут і торговий '+(row.hidden?'▾':'▴');
                        toggle.setAttribute('aria-expanded',String(!row.hidden));
                    },'expiry-route-filter-toggle');toggle.setAttribute('aria-expanded',String(!row.hidden));controls.append(toggle);
                }
                controls.append(row);
                if(dashboard.view==='team')return;
            }
            const choices=dashboard.view==='risk'?['all','due','confirmed','critical','history1c']:dashboard.view==='actions'?['all','proposed','approved']:[];
            const modes=el('div',null,'expiry-dash-filters '+(choices.length===3?'three':choices.length===5?'history-five':''));
            for(const key of choices){
                const b=btn(dashModeLabels[key],()=>{
                    if(busy)return;
                    dashboard[modeKey()]=key;dashboard.offset=0;syncModes();load();
                });b.dataset.mode=key;modes.append(b);modeButtons.push(b);
            }
            if(choices.length){controls.append(modes);syncModes();}
            const input=el('input');input.type='search';input.maxLength=160;input.placeholder=dashboard.view==='actions'?'Точка, товар, автор пропозиції':'Точка, адреса, товар або артикул';
            input.setAttribute('aria-label',input.placeholder);input.value=dashboard[searchKey()];
            input.oninput=()=>{
                dashboard[searchKey()]=input.value;dashboard.offset=0;
                clearTimeout(timer);timer=setTimeout(()=>{if(!busy&&ticket===seq)load();},350);
            };controls.append(input);
            if(dashboard.view==='risk'){
                const tools=el('div',null,'expiry-dash-links');
                tools.append(btn('Усі точки →',openOverview),btn('Налаштування →',()=>openSettings(openDashboard)));controls.append(tools);
            }else if(dashboard.view==='actions')controls.append(btn('Журнал усіх дій →',()=>openActions(null,openDashboard),'expiry-secondary'));
        }
        const globalRisk=mode=>{if(busy)return;dashboard.rep=0;dashboard.riskSearch='';switchView('risk',mode);};
        const globalAction=mode=>{if(busy)return;dashboard.actionSearch='';switchView('actions',mode);};
        function renderSummary(s){
            overview.replaceChildren();
            if(dashboard.view==='risk'){
                const grid=el('div',null,'expiry-dash-metrics expiry-compact-metrics');
                grid.append(dashMetric('Потрібно перевірити',s.duePositions,fmt(s.dueShops)+' точок','amber',()=>globalRisk('due')),
                    dashMetric('Підтверджені ризики',s.confirmedPositions,fmt(s.criticalConfirmed)+' критичних','red',()=>globalRisk('confirmed')));
                const footer=el('div',null,'expiry-dash-substats');
                footer.append(el('strong','Перевірено сьогодні: '+fmt(s.checkedToday)),el('span','По всіх точках'));
                overview.append(grid,footer);
                if(s.warningPositions!==undefined){
                    const b=btn('',()=>switchView('warnings'),'expiry-warning-shortcut');
                    b.append(el('div','⚠ Проблемні товари за історією 1С'),el('strong',fmt(s.warningPositions)+' · '+fmt(s.warningShops)+' точок →'));
                    overview.append(b);
                }

                if(s.noSettings)overview.append(el('p','Терміни товарів ще не налаштовані.','expiry-notice'));
                else if(s.unmapped||s.noHistory)overview.append(el('p',[s.unmapped?fmt(s.unmapped)+' без однозначного коду 1С':'',s.noHistory?fmt(s.noHistory)+' без історії контрольованих поставок':''].filter(Boolean).join(' · '),'expiry-note'));
            }else if(dashboard.view==='warnings'){
                const grid=el('div',null,'expiry-dash-metrics expiry-return-summary');
                grid.append(stat('Товар / точка',s.warningPositions,'red'),stat('Проблемні точки',s.warningShops,'amber'));
                const note=el('details',null,'expiry-warning-rules');note.append(el('summary','Як визначається ризик?'),
                    el('p','За 90 днів: від 2 різних документів повернення і повернено від 3 кг / 10 шт, або не менш ніж 15% реалізації (від 1 кг / 3 шт та без відомих розбіжностей одиниць).'),
                    el('p','Тільки зіставлені дані 1С. Це не фактичний залишок; неповна історія може не показати всі ризики.'));
                overview.append(grid,note);
                if(s.warningDataAvailable===false)overview.append(el('p','Історія 1С тимчасово недоступна. Оновіть екран.','expiry-notice'));
            }else if(dashboard.view==='actions'){
                const grid=el('div',null,'expiry-dash-metrics');
                grid.append(dashMetric('Очікують погодження',s.pendingActions,'Потрібне рішення','amber',()=>globalAction('proposed')),
                    dashMetric('Погоджено',s.approvedActions,'Очікує виконання','blue',()=>globalAction('approved')));
                overview.append(grid,el('p','Погодження не змінює ціни, залишки чи документи.','expiry-note'));
            }else{
                overview.append(el('p',dashboard.day===0?'Перевірки та відмітки сьогоднішнього маршруту.':'Плановий маршрут: показано поточні ризики, а не майбутнє виконання.','expiry-dash-team-note'));
            }
        }
        function renderRisk(row){
            const i=row.item,ob=i.observation;
            const card=el('article',null,'expiry-dash-card '+(row.actualCritical?'critical':i.confirmedRisk?'confirmed':'estimate'));
            const top=el('div',null,'expiry-dash-card-top'),info=el('div');
            info.append(el('h3',i.productName),el('p',row.shopName+(row.address?' · '+row.address:''),'expiry-dash-shop'));
            top.append(info,badge(row.actualCritical?'Критично':i.confirmedRisk?'Підтверджено':'Перевірити',row.actualCritical||i.confirmedRisk?'red':'amber'));card.append(top);
            const meta=el('p','Арт. '+i.article+(row.repNames?.length?' · '+row.repNames.join(', '):' · Поза обраними маршрутами'),'expiry-note');card.append(meta);
            if(i.confirmedRisk&&ob){
                const actual=el('div',null,'expiry-dash-fact');
                const left=el('div');left.append(el('strong',fmt(ob.quantity)+' '+ob.unit),el('small','Залишок при перевірці '+date(ob.checkedAt)));
                const right=el('div');right.append(el('strong',date(ob.expiryDate)),el('small',daysText(i.actualDaysLeft)));
                actual.append(left,right);card.append(actual);
            }
            if(i.estimatedExpiry)card.append(el('p','Розрахункова дата: '+date(i.estimatedExpiry)+' · не фактичний залишок','expiry-dash-estimate'));
            const evidence=historyEvidence(i);if(evidence)card.append(evidence);
            const chips=el('div',null,'expiry-dash-chips');
            if(i.needsCheck)chips.append(badge('Відкрита перевірка','amber'));
            else if(row.checkedToday)chips.append(badge('Перевірено сьогодні','green'));
            if(row.actionStatus)chips.append(badge(actionStatuses[row.actionStatus]||row.actionStatus,row.actionStatus==='proposed'?'amber':'green'));
            if(chips.children.length)card.append(chips);
            const buttons=el('div',null,'expiry-dash-card-buttons');
            buttons.append(btn(i.needsCheck?'Перевірити':'Відкрити товар',()=>openShop(row.shopId,openDashboard,i.article),'expiry-primary'));
            if(row.canPropose)buttons.append(btn('Запропонувати дію',()=>openActionForm(row.shopId,i,openDashboard,()=>{
                dashboard.view='actions';dashboard.actionMode='proposed';dashboard.actionSearch='';dashboard.offset=0;return openDashboard();
            }),'expiry-secondary'));
            else if(row.actionId)buttons.append(btn('Дія на точці',()=>openActions(row.shopId,openDashboard),'expiry-secondary'));
            card.append(buttons);return card;
        }
        function renderTeam(reps){
            if(!reps.length){list.append(el('p','Немає активних торгових представників.','expiry-empty'));return;}
            for(const r of reps){
                const card=el('article',null,'expiry-dash-card expiry-dash-rep');
                const top=el('div',null,'expiry-dash-card-top');
                const info=el('div');info.append(el('h3',r.name),el('p',fmt(r.routeCount)+' точок · '+weekNames[dashboard.day],'expiry-note'));top.append(info);
                if(dashboard.day===0&&r.visitedWithPending)top.append(badge('Є відкриті після відмітки','amber'));card.append(top);
                const numbers=el('div',null,'expiry-dash-rep-stats');
                for(const [label,value,tone] of [['Перевірити, поз.',r.due,'amber'],['Ризик, поз.',r.confirmed,'red'],[dashboard.day===0?'Перевірив сьогодні':'Точок перевірити',dashboard.day===0?r.checkedBy:(r.points||[]).filter(p=>p.dueCount>0).length,'blue']]){
                    const box=el('div',null,tone);box.append(el('strong',fmt(value)),el('small',label));numbers.append(box);
                }card.append(numbers);
                if(dashboard.day===0&&r.visitedWithPending)card.append(el('p',fmt(r.visitedWithPending)+' точок мають відмітку маршруту та відкриті перевірки.','expiry-note'));
                if(dashboard.day===0&&r.checkedToday>r.checkedBy)card.append(el('p','Іншими працівниками перевірено: '+fmt(r.checkedToday-r.checkedBy),'expiry-note'));
                if(r.unmapped)card.append(el('p',fmt(r.unmapped)+' точок без доступного прив’язання до 1С.','expiry-notice'));
                card.append(btn('Показати товари маршруту →',()=>{dashboard.rep=Number(r.telegramId);dashboard.riskSearch='';switchView('risk','all');},'expiry-primary'));
                const points=(r.points||[]).slice().sort((a,b)=>Number(b.dueCount>0||b.confirmedCount>0)-Number(a.dueCount>0||a.confirmedCount>0)||b.dueCount-a.dueCount);
                const pointsList=el('div',null,'expiry-dash-points');
                let limit=8;
                const render=()=>{
                    pointsList.replaceChildren();
                    for(const p of points.slice(0,limit)){
                        const button=btn('',()=>openShop(p.shopId,openDashboard),'expiry-dash-point');
                        const left=el('div');left.append(el('strong',p.name),el('small',countText(p)));
                        if(dashboard.day===0&&p.visited)left.append(el('small','Є відмітка маршруту'));
                        button.append(left,badge(p.dueCount?fmt(p.dueCount):p.confirmedCount?'Ризик':'›',p.dueCount?'amber':p.confirmedCount?'red':''));
                        pointsList.append(button);
                    }
                    if(points.length>limit)pointsList.append(btn('Ще '+fmt(points.length-limit)+' точок',()=>{limit+=20;render();},'expiry-secondary'));
                    if(!points.length)pointsList.append(el('p',dashboard.day===0?'На сьогодні маршруту немає. Оберіть день тижня.':'У плані на цей день немає точок.','expiry-empty'));
                };render();card.append(pointsList);list.append(card);
            }
        }
        function renderPaging(data){
            paging.replaceChildren();paging.hidden=!(data.offset>0||data.hasMore);
            const prev=btn('← Назад',()=>{dashboard.offset=Math.max(0,data.offset-data.pageSize);load();},'expiry-secondary');
            const next=btn('Далі →',()=>{dashboard.offset=data.offset+data.pageSize;load();},'expiry-secondary');
            prev.disabled=data.offset===0;next.disabled=!data.hasMore;
            paging.append(prev,el('span',fmt(data.offset+1)+'–'+fmt(Math.min(data.offset+data.pageSize,data.count))+' / '+fmt(data.count)),next);
        }
        async function load(){
            if(busy||ticket!==seq)return;
            clearTimeout(timer);const id=++request;abort?.abort();abort=new AbortController();
            const controller=abort,timeout=setTimeout(()=>controller.abort(),18000);
            const view=dashboard.view,mode=view==='team'||view==='warnings'?'all':dashboard[modeKey()];
            const params=new URLSearchParams({day:String(dashboard.day),view,mode,
                rep:String(view==='risk'?dashboard.rep:0),search:view==='team'?'':dashboard[searchKey()].trim(),offset:String(dashboard.offset)});
            refresh.disabled=true;list.replaceChildren();paging.hidden=true;status.textContent='Завантаження…';
            try{
                const r=await fetch(API_BASE_URL+'/api/expiry/dashboard?'+params.toString(),{cache:'no-store',signal:controller.signal,
                    headers:{'X-Telegram-Init-Data':tg.initData}});
                if(!r.ok){const err=await r.json().catch(()=>({}));throw new Error(err.message||(r.status===403?'Немає доступу':'Помилка API: '+r.status));}
                const data=await r.json();
                if(id!==request||ticket!==seq)return;
                if(!data.summary||!Array.isArray(data.team))throw new Error('Невідповідна версія API. Оновіть сервер.');
                last=data;dashboard.offset=data.offset||0;if(fillReps(data.team)){dashboard.offset=0;load();return;}
                const s=data.summary,stamp=new Date(data.generatedAt);
                const clock=Number.isNaN(+stamp)?'':new Intl.DateTimeFormat('uk-UA',{timeZone:'Europe/Kyiv',hour:'2-digit',minute:'2-digit'}).format(stamp);
                dateLine.textContent=date(data.date)+(clock?' · оновлено '+clock:'');
                tabs.risk.textContent='Перевірки';tabs.team.textContent='Команда';
                if(view==='warnings'&&!Array.isArray(data.warningRows))throw Error('Оновіть сервер для перегляду проблемних товарів.');
                const n=s.pendingActions+s.approvedActions;tabs.actions.textContent=n?'Дії · '+fmt(n):'Дії';
                renderSummary(s);list.replaceChildren();
                if(view==='team'){
                    status.textContent='Торгові представники · '+fmt(data.team.length);renderTeam(data.team);
                }else{
                    status.textContent=fmt(data.count)+(view==='risk'?' позицій за фільтром':view==='warnings'?' проблемних товарів за фільтром':' активних дій за фільтром');
                    const rows=view==='risk'?(data.riskRows||[]):view==='warnings'?data.warningRows:(data.actionRows||[]);
                    if(!rows.length)list.append(el('p',view==='risk'?'Немає позицій за цим фільтром.':view==='warnings'?(s.warningDataAvailable===false?'Не вдалося прочитати історію 1С.':'Немає попереджень за зіставленими звітами 1С та цим фільтром.'):'Немає активних дій за цим фільтром.','expiry-dash-empty'));
                    for(const row of rows){
                        if(view==='warnings'){
                            const card=warningCard(row.warning,row.shopName+(row.address?' · '+row.address:''));
                            card.append(btn('Відкрити точку →',()=>openShop(row.shopId,openDashboard,row.warning.article,true),'expiry-primary'));
                            list.append(card);
                        }else list.append(view==='risk'?renderRisk(row):actionCard(row,ticket,load,()=>openShop(row.shopId,openDashboard,row.article)));
                    }
                    renderPaging(data);
                }
            }catch(e){
                if(id!==request||ticket!==seq)return;
                overview.replaceChildren();status.textContent=e.name==='AbortError'?'Час очікування вичерпано':e.message;
                list.replaceChildren(btn('Повторити',load,'expiry-primary'),btn('Відкрити попередній екран точок',openOverview,'expiry-secondary'));
            }finally{clearTimeout(timeout);if(id===request&&ticket===seq)refresh.disabled=false;}
        }
        syncTabs();buildControls();await load();
    }

    async function openTeam(){
        if(busy||!access?.manager)return;
        const ticket=startScreen('team','Контроль команди','Перевірки на маршрутах сьогодні',openOverview);
        try{
            const data=await api('team');if(ticket!==seq)return;
            const reps=data.reps||[];body.replaceChildren(el('p',date(data.date),'expiry-note'));
            if(!reps.length)body.append(el('p','Немає активних торгових представників.','expiry-empty'));
            for(const rep of reps){
                const card=el('section',null,'expiry-item');
                const title=el('h3',rep.name);card.append(title,el('p','Точок в маршруті: '+rep.routeCount,'expiry-note'));
                const stats=el('div',null,'expiry-stats');
                stats.append(stat('Перевірив ТП',rep.checkedBy),stat('Перевірки залишились',rep.due,'amber'),
                    stat('Є відмітка, є перевірки',rep.visitedWithPending,'red'),stat('Підтверджені ризики',rep.confirmed,'red'));
                card.append(stats);
                if(rep.checkedToday>rep.checkedBy)card.append(el('p','Іншими працівниками перевірено на маршруті: '+(rep.checkedToday-rep.checkedBy),'expiry-note'));
                if(rep.unmapped)card.append(el('p','Без доступного прив’язання до 1С: '+rep.unmapped,'expiry-notice'));
                const list=el('div',null,'expiry-list');
                const onlyPending=el('input');onlyPending.type='checkbox';onlyPending.checked=true;
                const label=el('label','Лише ризики та залишені перевірки','expiry-check-label');label.prepend(onlyPending);card.append(label,list);
                const render=()=>{
                    list.replaceChildren();
                    const points=(rep.points||[]).filter(p=>!onlyPending.checked||p.dueCount||p.confirmedCount);
                    for(const p of points){
                        const b=btn('',()=>openShop(p.shopId,openTeam),'expiry-shop-row');
                        const left=el('div',null,'expiry-shop-title');
                        left.append(el('strong',p.name),el('small',p.address),el('span',countText(p),'expiry-note'));
                        const status=p.visited?(p.dueCount?'Є відмітка · відкриті перевірки':'Відмічено в маршруті'):'Ще немає відмітки маршруту';
                        left.append(el('small',status));
                        b.append(left,badge(p.dueCount?'Ще '+p.dueCount:'›',p.dueCount&&p.visited?'red':'amber'));list.append(b);
                    }
                    if(!points.length)list.append(el('p','За фільтром точок немає.','expiry-empty'));
                };onlyPending.onchange=render;render();body.append(card);
            }
            body.append(el('p','Відмітка маршруту з відкритими перевірками — це сигнал для перевірки, а не доказ порушення. Підсумки належать до маршруту, виконання показано за автором останньої перевірки.','expiry-note'));
        }catch(error){errorScreen(ticket,error,openTeam);}
    }

    function actionCard(r,ticket,reload,openPoint){
        const card=el('article',null,'expiry-item'),top=el('div',null,'expiry-item-top');
        const left=el('div');left.append(el('h3',r.productName),el('p',r.shopName+' · арт. '+r.article,'expiry-note'));
        top.append(left,badge(actionStatuses[r.status]||r.status,r.status==='proposed'?'amber':r.status==='approved'?'green':''));card.append(top);
        card.append(el('strong',actionLabels[r.kind]+' · '+fmt(r.quantity)+' '+r.unit),
            el('p','Найраніша дата з перевірки: '+date(r.expiryDate)));
        if(r.kind==='discount')card.append(el('p','Запропоновано: −'+r.discountPercent+'%'));
        if(r.kind==='transfer')card.append(el('p','Цільова точка: '+r.targetShopName));
        if(r.note)card.append(el('p','Примітка: '+r.note));
        card.append(el('p','Автор: '+(r.proposedByName||r.proposedBy)+' · '+date(r.proposedAt),'expiry-note'));
        if(r.status!=='proposed')card.append(el('p','Оновив: '+(r.updatedByName||r.updatedBy)+' · '+date(r.updatedAt),'expiry-note'));
        if(r.decisionNote)card.append(el('p','Коментар до рішення: '+r.decisionNote));
        const canEdit=access.manager||r.canCancel||(r.status==='approved'&&r.canComplete);
        if(canEdit&&['proposed','approved'].includes(r.status)){
            const note=el('input');note.placeholder='Коментар до рішення (необов’язково)';note.maxLength=500;
            const controls=el('div',null,'expiry-check-actions');
            const decide=async(decision)=>{
                if(busy||ticket!==seq)return;
                if(!confirm(actionStatuses[decision]+': підтвердити?'))return;
                busy=true;for(const b of controls.children)b.disabled=true;
                try{
                    await api('actions/'+r.id,'PUT',{expectedVersion:r.version,decision,note:note.value.trim()});
                    showNotice(decision==='done'?'Збережено. Повторно перевірте залишок.':'Рішення збережено');
                    busy=false;if(ticket===seq)await reload();
                }catch(error){busy=false;for(const b of controls.children)b.disabled=false;showNotice(error.message,true);
                    if(error.status===409&&ticket===seq)await reload();}
                finally{busy=false;}
            };
            if(access.manager&&r.status==='proposed') controls.append(btn('Погодити',()=>decide('approved'),'expiry-primary'),btn('Відхилити',()=>decide('rejected')));
            if(r.status==='approved'&&r.canComplete)controls.append(btn('Виконано',()=>decide('done'),'expiry-primary'));
            if(r.canCancel)controls.append(btn('Скасувати',()=>decide('cancelled')));
            card.append(note,controls);
        }
        if(r.status==='done')card.append(el('p','Потрібно повторно перевірити фактичний залишок.','expiry-note'));
        if(openPoint)card.append(btn('Відкрити товар на точці →',openPoint,'expiry-secondary'));
        return card;
    }

    async function openActions(shopId,back){
        if(busy)return;
        const ticket=startScreen('actions',shopId?'Дії щодо залишків':access?.manager?'Погодження дій':'Дії на моїх точках',
            'Погодження не змінює залишки, ціни, замовлення або накладні.',back);
        try{
            const rows=await api('actions'+(shopId?'?shopId='+encodeURIComponent(shopId):''));if(ticket!==seq)return;
            body.replaceChildren();
            const stats=el('div',null,'expiry-stats');
            stats.append(stat('Очікує',rows.filter(x=>x.status==='proposed').length,'amber'),stat('Погоджено',rows.filter(x=>x.status==='approved').length));
            const modes=el('div',null,'expiry-tabs expiry-tabs-three'),list=el('div',null,'expiry-list');
            let mode='open';
            const search=el('input');search.type='search';search.placeholder='Точка, товар';
            const render=()=>{
                for(const b of modes.children)b.classList.toggle('active',b.dataset.mode===mode);
                list.replaceChildren();
                const term=search.value.trim().toLowerCase();
                const filtered=rows.filter(r=>(mode==='all'||mode==='open'&&['proposed','approved'].includes(r.status)||mode==='closed'&&!['proposed','approved'].includes(r.status))&&
                    (r.shopName+' '+r.article+' '+r.productName).toLowerCase().includes(term));
                if(!filtered.length)list.append(el('p','Немає дій за цим фільтром.','expiry-empty'));
                for(const r of filtered)list.append(actionCard(r,ticket,()=>openActions(shopId,back)));
            };
            for(const [v,label] of [['open','Активні'],['closed','Завершені'],['all','Усі']]){
                const b=btn(label,()=>{mode=v;render();});b.dataset.mode=v;modes.append(b);
            }
            search.oninput=render;body.append(stats,modes,search,list);render();
        }catch(error){errorScreen(ticket,error,()=>openActions(shopId,back));}
    }

    async function openActionForm(shopId,item,back,savedCallback){
        if(busy||!item.observation)return;
        const ticket=startScreen('action-form','Запропонувати дію',item.productName,back);
        const ob=item.observation;
        body.replaceChildren(el('p','Фактична перевірка: '+fmt(ob.quantity)+' '+ob.unit+' · найраніша дата '+date(ob.expiryDate),'expiry-notice'));
        const form=el('form',null,'expiry-item');
        const kind=el('select');
        const canSell=item.actualDaysLeft>0;
        for(const [v,label] of Object.entries(actionLabels)){
            if(!canSell&&v!=='withdraw')continue;
            const o=el('option',label);o.value=v;kind.append(o);
        }
        const kindLabel=el('label','Дія');kindLabel.append(kind);
        const qty=el('input');qty.type='number';qty.step=ob.unit==='шт'?'1':'0.001';qty.min=qty.step;qty.max=String(ob.quantity);qty.placeholder='Вкажіть кількість';qty.required=true;
        const qtyLabel=el('label','Кількість, '+ob.unit);qtyLabel.append(qty);
        const discount=el('input');discount.type='number';discount.step='1';discount.min='1';discount.max='100';discount.value='10';
        const discountLabel=el('label','Знижка, %');discountLabel.append(discount);
        const targetWrap=el('div',null,'expiry-targets');
        const search=el('input');search.type='search';search.placeholder='Знайти точку за назвою / адресою';
        const target=el('select');const targetLabel=el('label','Цільова точка');targetLabel.append(target);
        const targetHint=el('p','Підказка: за кількістю зібраних замовлень цього товару за 30 днів, не фактичними продажами магазину.','expiry-note');
        targetWrap.append(search,targetLabel,targetHint);
        let options=[],loaded=false;
        const renderTargets=()=>{
            const last=target.value;target.replaceChildren();
            const placeholder=el('option',loaded?'Оберіть точку':'Завантаження…');placeholder.value='';target.append(placeholder);
            const term=search.value.toLowerCase().trim();
            for(const row of options.filter(x=>(x.name+' '+x.address+' '+x.id).toLowerCase().includes(term)).slice(0,100)){
                const o=el('option',row.name+' · '+row.address+(row.orders?' · '+row.orders+' збірок / '+fmt(row.quantity)+' '+row.unit:''));o.value=String(row.id);target.append(o);
            }
            if([...target.children].some(o=>o.value===last))target.value=last;
        };
        search.oninput=renderTargets;renderTargets();
        const sync=()=>{discountLabel.hidden=kind.value!=='discount';targetWrap.hidden=kind.value!=='transfer';};
        kind.onchange=sync;sync();
        const note=el('input');note.maxLength=500;note.placeholder='Домовленість з точкою, деталі';const label=el('label','Коментар');label.append(note);
        const error=el('p','','expiry-error'),save=el('button','На погодження','expiry-primary');save.type='submit';
        form.append(kindLabel,qtyLabel,discountLabel,targetWrap,label,error,save);
        body.append(form,el('p','Вказуйте лише фактичну кількість товару з відповідною датою, а не весь залишок, якщо дати різні. Перед продажем чи переміщенням повторно перевірте дату, цілісність і умови зберігання. Погодження не є оформленням документа.','expiry-note'));
        form.onsubmit=async e=>{
            e.preventDefault();if(busy||seq!==ticket)return;
            const n=Number(qty.value),d=Number(discount.value),t=Number(target.value);
            if(!qty.value||!Number.isFinite(n)||n<=0||n>ob.quantity||ob.unit==='шт'&&!Number.isInteger(n)||
                kind.value==='discount'&&(!Number.isInteger(d)||d<1||d>100)||kind.value==='transfer'&&(!t||!options.some(x=>x.id===t))){
                error.textContent='Перевірте кількість, знижку або цільову точку.';return;
            }
            busy=true;save.disabled=true;error.textContent='';
            try{
                await api('shop/'+shopId+'/actions','POST',{article:item.article,expectedVersion:ob.version,kind:kind.value,quantity:n,
                    discountPercent:kind.value==='discount'?d:null,targetShopId:kind.value==='transfer'?t:null,note:note.value.trim()});
                busy=false;showNotice('Пропозицію збережено');if(ticket===seq)await (savedCallback?savedCallback():openActions(shopId,back));
            }catch(e){error.textContent=e.message;save.disabled=false;}
            finally{busy=false;}
        };
        if(canSell){
            try{options=await api('shop/'+shopId+'/action-options?article='+encodeURIComponent(item.article));loaded=true;if(ticket===seq)renderTargets();}
            catch{if(ticket===seq){loaded=true;targetHint.textContent='Не вдалося завантажити цільові точки. Інші дії доступні.';renderTargets();}}
        }
    }

    function numberField(label,value,min,max) {
        const wrap=el('label',label);const input=el('input');input.type='number';input.min=String(min);input.max=String(max);input.step='1';input.inputMode='numeric';input.value=String(value);wrap.append(input);return {wrap,input};
    }
    async function openSettings(back) {
        if (busy || !access?.manager) return;
        const ticket=startScreen('settings','Терміни товарів','Налаштування перевірок для кожного артикулу.',back);
        try {
            const rows=await api('settings'); if(ticket!==seq)return;
            const selected=new Set();
            const fields=el('div',null,'expiry-fields');
            const shelf=numberField('Повний строк, днів',30,1,730);
            const remaining=numberField('При збірці, днів',25,1,730);
            const warning=numberField('Попередження, днів',14,1,730);
            const critical=numberField('Критично, днів',7,0,730);
            fields.append(shelf.wrap,remaining.wrap,warning.wrap,critical.wrap);
            const enabled=el('input');enabled.type='checkbox';enabled.checked=true;
            const enabledLabel=el('label','Контроль увімкнено','expiry-check-label');enabledLabel.prepend(enabled);
            const putValues=(s,r,w,c,active=true)=>{shelf.input.value=s;remaining.input.value=r;warning.input.value=w;critical.input.value=c;enabled.checked=active;};
            const presets=el('div',null,'expiry-check-actions');
            presets.append(btn('30 днів',()=>putValues(30,25,14,7),'expiry-secondary'),btn('120 днів',()=>putValues(120,110,21,7),'expiry-secondary'));
            const search=el('input');search.type='search';search.placeholder='Назва, артикул';
            const category=el('select');category.setAttribute('aria-label','Категорія');
            const all=el('option','Усі категорії');all.value='';category.append(all);
            for(const name of [...new Set(rows.map(x=>x.category))].sort()){const option=el('option',name);option.value=name;category.append(option);}
            const filter=el('select');filter.setAttribute('aria-label','Статус налаштування');
            for(const [v,n] of [['all','Усі товари'],['unset','Без налаштувань'],['enabled','Контроль увімкнено'],['disabled','Контроль вимкнено']]){const o=el('option',n);o.value=v;filter.append(o);}
            const count=el('strong','Обрано: 0');
            const list=el('div',null,'expiry-list');
            let limit=100;
            const filtered=()=>rows.filter(p=>(!category.value||p.category===category.value)
                &&(p.name+' '+p.article).toLowerCase().includes(search.value.trim().toLowerCase())
                &&(filter.value==='all'||filter.value==='unset'&&!p.settings||filter.value==='enabled'&&p.settings?.enabled||filter.value==='disabled'&&p.settings&&!p.settings.enabled));
            const save=btn('Зберегти обрані товари',async()=>{
                if(busy || !selected.size)return;
                const values=[shelf,remaining,warning,critical].map(x=>Number(x.input.value));
                if([shelf,remaining,warning,critical].some(x=>!x.input.value)||values.some(v=>!Number.isInteger(v)) ||
                   values[0]<1||values[0]>730||values[1]<1||values[1]>values[0]||values[2]<1||values[2]>values[1]||values[3]<0||values[3]>values[2]){
                    showNotice('Критичний ≤ попередження ≤ залишок ≤ повний строк',true);return;
                }
                if(!confirm('Застосувати налаштування до '+selected.size+' товарів?'))return;
                busy=true;save.disabled=true;
                try {
                    await api('settings','PUT',{articles:[...selected],shelfDays:values[0],remainingDays:values[1],warningDays:values[2],criticalDays:values[3],enabled:enabled.checked});
                    showNotice('Терміни збережено');busy=false;refreshBadges();if(ticket===seq)await openSettings(back);
                } catch(error){showNotice(error.message,true);}
                finally{busy=false;save.disabled=!selected.size;}
            },'expiry-primary');
            const updateCount=()=>{count.textContent='Обрано: '+selected.size;save.disabled=!selected.size||busy;};
            const render=()=>{
                list.replaceChildren();
                const shown=filtered(); for(const p of shown.slice(0,limit)){
                    const row=el('div',null,'expiry-setting-row');
                    const label=el('label');const check=el('input');check.type='checkbox';check.checked=selected.has(p.article);
                    check.onchange=()=>{check.checked?selected.add(p.article):selected.delete(p.article);updateCount();};
                    const info=el('div');info.append(el('strong',p.name),el('small',p.article+' · '+p.category),
                        el('small',p.settings?(p.settings.enabled?'Контроль: ':'Вимкнено · ')+p.settings.remainingDays+'/'+p.settings.warningDays+'/'+p.settings.criticalDays+' днів':'Не налаштовано'));
                    label.append(check,info);
                    const edit=btn('Змінити',()=>{
                        selected.clear();selected.add(p.article);
                        if(p.settings){const s=p.settings;putValues(s.shelfDays,s.remainingDays,s.warningDays,s.criticalDays,s.enabled);}
                        else putValues(30,25,14,7);
                        render();fields.scrollIntoView({block:'start'});
                    },'expiry-secondary');
                    row.append(label,edit);list.append(row);
                }
                if(!shown.length)list.append(el('p','Товарів не знайдено','expiry-empty'));
                if(shown.length>limit)list.append(btn('Показати ще',()=>{limit+=100;render();},'expiry-secondary'));
                updateCount();
            };
            const bulk=el('div',null,'expiry-bulk');
            bulk.append(count,btn('Обрати за фільтром',()=>{for(const p of filtered())selected.add(p.article);render();},'expiry-secondary'),
                btn('Скинути',()=>{selected.clear();render();},'expiry-secondary'));
            search.oninput=category.onchange=filter.onchange=()=>{limit=100;render();};
            const inputFilters=el('div',null,'expiry-fields');inputFilters.append(category,filter);
            body.replaceChildren(el('p','Виберіть товари або категорію, встановіть фактичні строки від виробника. Пресети — лише початкові значення.','expiry-notice'),presets,fields,enabledLabel,
                el('h3','Товари з довідника'),search,inputFilters,bulk,list);
            footer.append(save);footer.hidden=false;render();
        } catch(error){errorScreen(ticket,error,()=>openSettings(back));}
    }

    // Show an automatic count beside the selected shop, without opening a dialog.
    let shopLaunch = null, selectedData = null, selectedDataAt = 0;
    function riskItems(shopId,items){
        if(!selectedData||Number(selectedData.shopId)!==Number(shopId))return [];
        const articles=new Set((items||[]).map(x=>String(x.article||'').trim()));
        return (selectedData.items||[]).filter(x=>x.confirmedRisk&&x.observation?.quantity>0&&articles.has(String(x.article)));
    }
    function historyRisks(shopId,items){
        if(!selectedData||Number(selectedData.shopId)!==Number(shopId))return [];
        const articles=new Set((items||[]).map(x=>String(x.article||'').trim()));
        return (selectedData.returnWarnings||[]).filter(x=>articles.has(String(x.article)));
    }
    function historyWarningText(w){
        const h=w.history1C;
        return w.productName+' · повернено '+fmt(h.returned)+' '+h.unit+' · '+fmt(h.returnDocs)+' док.'+(h.returnRatio==null?'':' · '+fmt(h.returnRatio)+'%');
    }
    function cartWarning(){
        const anchor=document.getElementById('drawerSendButton');if(!anchor)return;
        let warning=document.getElementById('expiryCartWarning');
        const shop=typeof getSelectedShop==='function'?getSelectedShop():selectedShop;
        const items=typeof state!=='undefined'?state.orderCart:[];
        const risks=riskItems(shop?.id,items),history=historyRisks(shop?.id,items);
        if(!risks.length&&!history.length){if(warning)warning.hidden=true;return;}
        if(!warning){warning=el('div',null,'expiry-cart-warning');warning.id='expiryCartWarning';anchor.before(warning);}
        warning.hidden=false;warning.replaceChildren();
        if(risks.length)warning.append(el('strong','У точці є підтверджені ризикові залишки'),
            ...risks.slice(0,5).map(x=>el('p',x.productName+' · '+fmt(x.observation.quantity)+' '+x.observation.unit+' · перевірено '+date(x.observation.checkedAt))),
            ...(risks.length>5?[el('small','Ще '+fmt(risks.length-5)+' поз.')]:[]));
        if(history.length)warning.append(el('strong','⚠ Часті / великі повернення на цій точці'),
            ...history.slice(0,5).map(w=>el('p',historyWarningText(w))),
            ...(history.length>5?[el('small','Ще '+fmt(history.length-5)+' поз.')]:[]));
        warning.append(el('small','Уточніть попит та залишок. Замовлення не блокується.'));
    }
    window.viarExpiryCartWarning=cartWarning;
    window.viarExpiryConfirmOrder=order=>{
        const risks=riskItems(order.shop.id,order.orderItems),history=historyRisks(order.shop.id,order.orderItems);
        if(!risks.length&&!history.length)return true;
        const lines=[];
        if(risks.length)lines.push('Підтверджений ризиковий залишок:',...risks.slice(0,5).map(x=>x.productName+' ('+fmt(x.observation.quantity)+' '+x.observation.unit+')'),...(risks.length>5?['Ще '+(risks.length-5)+' поз.']:[]));
        if(history.length)lines.push('Історія 1С: часті / великі повернення:',...history.slice(0,5).map(historyWarningText),...(history.length>5?['Ще '+(history.length-5)+' поз.']:[]));
        return confirm(lines.join('\n')+'\n\nУточніть необхідність поставки. Продовжити замовлення?');
    };
    window.viarExpiryRefreshForOrder=async order=>{
        if(!allowed()||!order.orderItems?.length)return;
        if(Number(selectedData?.shopId)===Number(order.shop.id)&&Date.now()-selectedDataAt<15000)return;
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000);
        try{
            const r=await fetch(API_BASE_URL+'/api/expiry/shop/'+order.shop.id,{
                cache:'no-store',signal:controller.signal,headers:{'X-Telegram-Init-Data':tg.initData}});
            if(r.ok){
                const data=await r.json();
                if(Number(selectedShop?.id)===Number(order.shop.id)){selectedData=data;selectedDataAt=Date.now();cartWarning();}
            }
        }catch{/* A failed risk read must not block order submission. Previously confirmed data stays visible. */}
        finally{clearTimeout(timer);}
    };
    window.viarExpiryRefreshCart=()=>{if(selectedShop&&allowed())shopChanged(selectedShop);};
    async function shopChanged(shop) {
        if(Number(shop?.id)!==Number(selectedShop?.id))selectedData=null;
        selectedShop=shop || null;
        cartWarning();
        const rev=++selectedRevision;
        if(!shopLaunch)return;
        shopLaunch.hidden=!shop || !allowed();
        if(shopLaunch.hidden)return;
        shopLaunch.textContent='Терміни · завантаження…';
        try {
            const data=await api('shop/'+shop.id);
            if(rev!==selectedRevision)return;
            selectedData=data;selectedDataAt=Date.now();cartWarning();
            shopLaunch.textContent='Терміни · '+countText(data);
            shopLaunch.classList.toggle('expiry-launch-warning',data.dueCount>0||data.confirmedCount>0||data.returnWarnings?.length>0);
        } catch {
            if(rev===selectedRevision){shopLaunch.textContent='Терміни · перевірити';shopLaunch.classList.remove('expiry-launch-warning');}
        }
    }

    async function routeBadges(routePanel) {
        const rev=++routeRevision;
        if(!allowed()||!routePanel||routePanel.hidden)return;
        try {
            const data=await api('overview');
            if(rev!==routeRevision||!routePanel.isConnected)return;
            const map=new Map((data.shops||[]).map(s=>[Number(s.shopId),s]));
            for(const card of routePanel.querySelectorAll('.route-shop-card[data-shop-id]')){
                card.querySelector('.expiry-route-badge')?.remove();
                const x=map.get(Number(card.dataset.shopId)); if(!x)continue;
                if(!x.dueCount&&!x.confirmedCount&&!x.checkedTodayCount&&!x.returnWarningCount&&x.state!=='unmapped')continue;
                const b=btn('Терміни · '+countText(x),()=>openShop(x.shopId),'expiry-route-badge');
                if(x.dueCount||x.confirmedCount||x.returnWarningCount)b.classList.add('expiry-launch-warning');
                const heading=card.querySelector('.route-shop-heading');
                if(heading)heading.after(b);else card.prepend(b);
            }
        }catch{/* Do not imply "no checks" on a failed request; overview has retry. */}
    }
    function refreshBadges(id) {
        if(selectedShop && (!id||Number(selectedShop.id)===Number(id))) shopChanged(selectedShop);
        const route=document.getElementById('myRoutePanel');if(route&&!route.hidden)routeBadges(route);
    }
    window.viarExpiryShopChanged=shopChanged;
    window.viarExpiryRouteBadges=routeBadges;

    async function mount(){
        await getAccess();
        if(!allowed())return;
        for(const [selector,id] of [['#crmHome .crm-home-links','expiryHomeLink'],['#crmMenu','expiryMenuLink']]){
            const root=document.querySelector(selector);
            if(root&&!document.getElementById(id)){const b=btn(access.manager?'Контроль повернень →':'Контроль термінів →',openExpiryEntry);b.id=id;root.append(b);}
        }
        const adminGrid=document.querySelector('#adminHome .admin-home-grid');
        if(access.manager&&adminGrid&&!document.getElementById('expiryAdminLink')){
            const b=btn('',()=>openSettings(),'expiry-admin-link');b.id='expiryAdminLink';b.append(el('strong','Терміни товарів'),el('small','Правила перевірки залишків'));adminGrid.append(b);
        }
        const anchor=document.getElementById('openShopCardButton');
        if(anchor&&!shopLaunch){shopLaunch=btn('Терміни · перевірити',()=>{if(selectedShop)openShop(selectedShop.id);},'expiry-shop-launch');shopLaunch.hidden=true;anchor.after(shopLaunch);}
        shopChanged(typeof getSelectedShop==='function'?getSelectedShop():selectedShop);
        const route=document.getElementById('myRoutePanel');if(route&&!route.hidden)routeBadges(route);
    }
    mount();
})();
