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
        ensurePanel();
        const id = ++seq; screen = name; currentShopId = null;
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
    function countText(data) {
        if (data.state !== 'ok') return stateText[data.state] || 'Немає даних';
        const parts = [];
        if (data.dueCount) parts.push('Перевірити: '+data.dueCount);
        if (data.confirmedCount) parts.push('Підтверджений ризик: '+data.confirmedCount);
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
        right.append(el('span','›','expiry-arrow')); b.append(left,right); return b;
    }

    async function openOverview() {
        if (busy) return;
        const id = startScreen('overview','Контроль термінів',access?.manager ? 'Усі активні торгові точки' : 'Мій маршрут на сьогодні');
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
            const filter = el('div',null,'expiry-tabs');
            let mode = 'due', limit = 80;
            const list = el('div',null,'expiry-list');
            const render = () => {
                const term = search.value.trim().toLowerCase();
                const filtered = shops.filter(s => (mode==='all'||mode==='due'&&s.dueCount>0||mode==='risk'&&s.confirmedCount>0||mode==='checked'&&s.checkedTodayCount>0)
                    && (s.name+' '+s.address+' '+s.shopId).toLowerCase().includes(term));
                list.replaceChildren();
                if (!filtered.length) list.append(el('p',mode==='all'?'Немає точок за цим пошуком.':'Немає точок за цим фільтром.','expiry-empty'));
                for (const s of filtered.slice(0,limit)) list.append(shopButton(s,openOverview));
                if (filtered.length>limit) list.append(btn('Показати ще',()=>{limit+=80;render();},'expiry-primary'));
                for (const b of filter.children) b.classList.toggle('active',b.dataset.mode===mode);
            };
            for (const [v,label] of [['due','Перевірити'],['risk','Ризик'],['checked','Перевірено'],['all','Усі точки']]) {
                const b=btn(label,()=>{mode=v;limit=80;render();}); b.dataset.mode=v; filter.append(b);
            }
            search.oninput = () => { limit=80;render(); };
            body.replaceChildren(totals);
            if (data.manager) body.append(btn('Налаштування термінів товарів →',()=>openSettings(openOverview),'expiry-primary'));
            if (shops.some(s=>s.state==='no_settings')) body.append(el('p','Контроль ще не налаштовано. Після призначення термінів з’явиться список товарів.','expiry-notice'));
            if (!shops.length) body.append(el('p',data.manager?'У довіднику немає активних точок.':'На сьогодні немає точок у маршруті.','expiry-note'));
            body.append(filter,search,list); render();
            body.append(el('p','Оцінка строків за зібраними замовленнями. Це не дані каси або фактичного залишку.','expiry-note'));
        } catch (error) { errorScreen(id,error,openOverview); }
    }

    async function openShop(id, back) {
        if (busy) return;
        const ticket=startScreen('shop','Перевірка залишків','Перевіряйте лише відібрані системою товари.',back);
        currentShopId = id;
        try {
            const data=await api('shop/'+id); if (ticket!==seq) return;
            body.replaceChildren();
            const title=el('section',null,'expiry-shop-hero');
            title.append(el('h3',data.name),el('p',data.address),el('strong',countText(data)));
            body.append(title);
            if (data.state!=='ok') {
                body.append(el('p',stateText[data.state]||'Немає даних','expiry-notice'));
                if (data.state==='no_settings' && access?.manager) body.append(btn('Налаштувати терміни',()=>openSettings(()=>openShop(id,back)),'expiry-primary'));
            }
            if (!data.items?.length && data.state==='ok') {
                body.append(el('p','Зараз немає товарів для перевірки за наявними даними. Нові поставки будуть відібрані при наближенні розрахункового терміну.','expiry-empty'));
            }
            let openForm = null;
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
                    if (ticket===seq) await openShop(id,back);
                } catch(error) {
                    busy=false;button.disabled=false;
                    showNotice(error.message,true);
                    if (error.status===409 && ticket===seq) await openShop(id,back);
                } finally { busy=false; }
            };
            for (const item of data.items||[]) {
                const card=el('article',null,'expiry-item');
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
                actions.append(absent,present);card.append(actions,form);body.append(card);
            }
            const displayed=new Set((data.items||[]).map(x=>x.article));
            const completed=(data.checkedToday||[]).filter(x=>!displayed.has(x.article));
            if(completed.length){
                body.append(el('h3','Перевірено сьогодні'));
                for(const x of completed){
                    const card=el('article',null,'expiry-item expiry-done');
                    const ob=x.observation;
                    card.append(el('strong',x.productName),badge(ob.quantity===0?'Товару немає':'Перевірено','green'),
                        el('p',ob.quantity===0?'Залишок 0':fmt(ob.quantity)+' '+ob.unit+' · до '+date(ob.expiryDate)));
                    if(ob.checkedByName)card.append(el('p','Перевірив: '+ob.checkedByName));
                    body.append(card);
                }
            }
            if (data.items?.length) body.append(el('p','Якщо перевірити не вдалося, залиште позицію без підтвердження. Вона залишиться у списку.','expiry-note'));
        } catch(error) { errorScreen(ticket,error,()=>openShop(id,back)); }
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
    let shopLaunch = null;
    async function shopChanged(shop) {
        selectedShop=shop || null;
        const rev=++selectedRevision;
        if(!shopLaunch)return;
        shopLaunch.hidden=!shop || !allowed();
        if(shopLaunch.hidden)return;
        shopLaunch.textContent='Терміни · завантаження…';
        try {
            const data=await api('shop/'+shop.id);
            if(rev!==selectedRevision)return;
            shopLaunch.textContent='Терміни · '+countText(data);
            shopLaunch.classList.toggle('expiry-launch-warning',data.dueCount>0||data.confirmedCount>0);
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
                if(!x.dueCount&&!x.confirmedCount&&!x.checkedTodayCount&&x.state!=='unmapped')continue;
                const b=btn('Терміни · '+countText(x),()=>openShop(x.shopId),'expiry-route-badge');
                if(x.dueCount||x.confirmedCount)b.classList.add('expiry-launch-warning');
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
            if(root&&!document.getElementById(id)){const b=btn('Контроль термінів →',openOverview);b.id=id;root.append(b);}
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
