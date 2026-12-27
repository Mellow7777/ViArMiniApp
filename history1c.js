(() => {
    'use strict';
    const el=(tag,text,cls)=>{
        const e=document.createElement(tag);
        if(text!==undefined)e.textContent=text;
        if(cls)e.className=cls;
        return e;
    };
    const btn=(text,fn,cls)=>{
        const b=el('button',text,cls);b.type='button';b.addEventListener('click',fn);return b;
    };
    const fmt=n=>Number(n||0).toLocaleString('uk-UA',{maximumFractionDigits:3});
    const norm=s=>String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('uk');
    const ratio=(r,s)=>s>0?Number(100*r/s).toLocaleString('uk-UA',{maximumFractionDigits:2})+'%':'—';
    async function api(path,options={}){
        const controller=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),90000);
        try{
            const r=await fetch(API_BASE_URL+path,{...options,headers:{
                'X-Telegram-Init-Data':window.Telegram?.WebApp?.initData||'',
                ...(options.headers||{})
            },signal:controller.signal,cache:'no-store'});
            let data;try{data=await r.json();}catch{}
            if(!r.ok)throw new Error(data?.message||data?.detail||
                (r.status===401||r.status===403?'Немає доступу':r.status===413?'Файл більший за 10 МБ':'Помилка API: '+r.status));
            return data;
        }finally{clearTimeout(timeout);}
    }
    let current=null;
    function open(){
        if(current)return;
        const panel=el('section',undefined,'returns-panel history1c-panel');
        panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Історія 1С');panel.setAttribute('aria-modal','true');
        current=panel;
        let owner=false,busy=false,preview=null,shopMap=new Map(),productMap=new Map(),suggestions=null,excludedKeys=new Set();
        let reportOffset=0,reportRevision=0,searchTimer,closed=false;
        const previousFocus=document.activeElement;
        const header=el('header'),body=el('div',undefined,'returns-body history1c-body'),status=el('p','','history1c-status');
        status.setAttribute('role','status');
        const title=el('h2','Історія 1С');
        const description=el('p','Проведені документи 1С · окремо від заявок Mini App.');
        const nav=el('div',undefined,'history1c-nav');
        const back=btn('← Назад',()=>{if(!busy)close();},'returns-back');
        const reportBtn=btn('Аналітика',()=>{if(!busy){preview=null;showReport();}});
        const importBtn=btn('Імпорт Excel',()=>{if(!busy)showImport();},'history1c-primary');
        importBtn.hidden=true;nav.append(reportBtn,importBtn);
        header.append(back,title,description,nav);
        panel.append(header,body);
        document.body.classList.add('returns-open');document.body.append(panel);
        function close(){
            closed=true;clearTimeout(searchTimer);document.removeEventListener('keydown',keyHandler);
            panel.remove();current=null;document.body.classList.remove('returns-open');previousFocus?.focus();
        }
        function keyHandler(e){if(e.key==='Escape'&&!busy)close();}
        document.addEventListener('keydown',keyHandler);
        function setBusy(v){
            busy=v;back.disabled=v;reportBtn.disabled=v;importBtn.disabled=v;
        }
        const stat=(label,value)=>{
            const box=el('div',undefined,'returns-stat');box.append(el('strong',value),el('span',label));return box;
        };
        function totals(t){
            const box=el('div',undefined,'returns-totals');
            box.append(stat('Реалізації · документи',fmt(t.saleDocs)),stat('Повернення · документи',fmt(t.returnDocs)),
                stat('Реалізовано, кг',fmt(t.saleKg)),stat('Повернено, кг',fmt(t.returnKg)),
                stat('Повернення / реалізація, кг',ratio(t.returnKg,t.saleKg)),
                stat('Реалізовано / повернено, цілі шт',fmt(t.salePcs)+' / '+fmt(t.returnPcs)));
            return box;
        }
        const from=el('input'),to=el('input'),search=el('input'),group=el('select');
        from.type=to.type='date';search.type='search';search.maxLength=160;search.placeholder='Точка, товар, артикул';
        for(const [v,s] of [['shop','За точками'],['product','За товарами']]){const o=el('option',s);o.value=v;group.append(o);}
        function label(s,input){const l=el('label',undefined,'returns-filter');l.append(el('span',s),input);return l;}
        function showReport(){
            if(closed)return;clearTimeout(searchTimer);reportOffset=0;reportRevision++;
            title.textContent='Історія 1С';description.textContent='Проведені документи 1С · окремо від заявок Mini App.';
            const filter=el('div',undefined,'returns-filters history1c-filter');
            filter.append(label('Від',from),label('До',to),label('Групування',group),search);
            const summary=el('div'),list=el('div',undefined,'returns-list'),msg=el('p','','history1c-status'),paging=el('div',undefined,'returns-paging');
            const prev=btn('←',()=>load(Math.max(0,reportOffset-40))),next=btn('→',()=>load(reportOffset+40)),page=el('span');
            paging.append(prev,page,next);paging.hidden=true;
            const logs=el('details',undefined,'history1c-card');logs.append(el('summary','Останні імпорти'));
            body.replaceChildren(filter,summary,msg,list,paging,logs);body.scrollTop=0;
            async function load(offset=0){
                const seq=++reportRevision;
                msg.textContent='Завантаження…';paging.hidden=true;prev.disabled=next.disabled=true;
                try{
                    const p=new URLSearchParams({group:group.value,search:search.value.trim(),offset:String(offset)});
                    if(from.value)p.set('from',from.value);if(to.value)p.set('to',to.value);
                    const data=await api('/api/history1c/report?'+p);
                    if(closed||seq!==reportRevision)return;
                    reportOffset=offset;
                    const t=data.summary;
                    const meta=el('p',data.first?'Збережені документи: '+data.first+' — '+data.last:'Ще немає імпортованих документів.','history1c-muted');
                    const warning=el('p','Незіставлених рядків: '+fmt(t.unmapped)+' · дробові шт: '+fmt(t.fractional)+
                        ' · рядки поза надійною вибіркою: '+fmt(t.notTrusted)+'. Сума повернення відсутня у '+fmt(t.missingReturnAmounts)+' рядках.', 'history1c-note');
                    const exclusionInfo=el('p','Виключено з вибірки: '+fmt(data.excludedRows)+' рядків.','history1c-muted');
                    exclusionInfo.hidden=data.exclusionVersion!==1;
                    if(owner&&data.exclusionVersion===1)exclusionInfo.append(btn('Виключені покупці',showExcluded,'history1c-excluded-link'));
                    summary.replaceChildren(meta,totals(t),warning,exclusionInfo,el('p','Відношення за період, не за партіями. Дробові шт не включено в підсумок цілих штук. Це звіт 1С, не підтвердження залишку.', 'history1c-muted'));
                    const cards=(data.rows||[]).map(r=>{
                        const c=el('article',undefined,'returns-card'),u=r.totals;
                        c.append(el('h3',r.name),el('p',r.code?'Код / арт. '+r.code:'Не зіставлено однозначно'),
                            el('p','Реалізація '+fmt(u.saleKg)+' кг · повернення '+fmt(u.returnKg)+' кг'),
                            el('strong',ratio(u.returnKg,u.saleKg)+' кг — відношення за період'),
                            el('p','Цілі шт: '+fmt(u.salePcs)+' / '+fmt(u.returnPcs)+' · повернення: '+fmt(u.returnDocs)+' док.'));
                        if(u.notTrusted)c.append(el('p','Потребують уточнення: '+fmt(u.notTrusted)+' рядків','history1c-note'));
                        return c;
                    });
                    list.replaceChildren(...cards);
                    msg.textContent=cards.length?'Групи за кількістю рядків повернення':'Немає даних за вибраними фільтрами.';
                    paging.hidden=offset===0&&!data.hasMore;prev.disabled=offset===0;next.disabled=!data.hasMore;
                    page.textContent=cards.length?(offset+1)+'–'+(offset+cards.length)+' / '+data.groupCount:'0';
                    logs.replaceChildren(el('summary','Останні імпорти'));
                    for(const i of data.imports||[])logs.append(el('p',i.fileName+' · '+i.from+' — '+i.to+
                        ' · нові '+i.added+', уточнено '+i.resolved+', повтори '+i.duplicate+', конфлікти '+i.conflict));
                }catch(e){if(!closed&&seq===reportRevision){msg.textContent=e.message;list.replaceChildren(btn('Повторити',()=>load(offset)));}}
            }
            from.onchange=to.onchange=group.onchange=()=>load(0);
            search.oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>load(0),280);};
            load();
        }
        function showExcluded(){
            if(!owner||closed||busy)return;
            reportRevision++;clearTimeout(searchTimer);preview=null;
            title.textContent='Виключені покупці';description.textContent='Не враховуються в аналітиці 1С. Документи збережені.';
            const tools=el('div',undefined,'history1c-card'),input=el('input');
            input.type='search';input.placeholder='Знайти покупця';
            const msg=el('p','Завантаження…','history1c-status'),list=el('div',undefined,'returns-list');
            tools.append(btn('← До аналітики',()=>{if(!busy)showReport();}),input,msg);
            body.replaceChildren(tools,list);body.scrollTop=0;
            let rows=[],limit=40;
            function draw(){
                const term=norm(input.value),matches=rows.filter(x=>!term||norm(x.name).includes(term));
                msg.textContent='Виключено: '+fmt(rows.length)+' · знайдено: '+fmt(matches.length);
                list.replaceChildren(...matches.slice(0,limit).map(x=>{
                    const c=el('article',undefined,'returns-card');
                    const restore=btn('Повернути в аналітику',async()=>{
                        if(busy)return;
                        setBusy(true);restore.disabled=true;msg.textContent='Відновлюємо…';
                        try{
                            await api('/api/history1c/exclusions/restore',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:x.key})});
                            rows=rows.filter(r=>r.key!==x.key);draw();
                            msg.textContent='Покупця повернуто в аналітику. Залишилось виключених: '+fmt(rows.length);
                        }catch(e){msg.textContent=e.message;}
                        finally{setBusy(false);restore.disabled=false;}
                    });
                    c.append(el('h3',x.name),el('p',fmt(x.lines)+' збережених рядків · всі періоди'),restore);
                    return c;
                }));
                if(matches.length>limit)list.append(btn('Показати ще',()=>{if(!busy){limit+=40;draw();}}));
                if(!matches.length)list.append(el('p','Немає покупців за фільтром.','history1c-muted'));
            }
            input.oninput=()=>{if(!busy){limit=40;draw();}};
            setBusy(true);
            api('/api/history1c/exclusions').then(data=>{if(!closed){rows=data.rows||[];draw();}})
                .catch(e=>{if(!closed){msg.textContent=e.message;list.append(btn('Повторити',showExcluded));}})
                .finally(()=>setBusy(false));
        }
        function showImport(){
            if(!owner||closed)return;reportRevision++;clearTimeout(searchTimer);
            preview=null;suggestions=null;excludedKeys.clear();shopMap.clear();productMap.clear();
            title.textContent='Імпорт історії 1С';description.textContent='Спочатку перегляд і зіставлення. Запис лише після підтвердження.';
            const box=el('div',undefined,'history1c-card');
            const file=el('input');file.type='file';file.accept='.xls,.xlsx';file.setAttribute('aria-label','Файл звіту 1С');
            const start=btn('Перевірити файл',async()=>{
                const f=file.files?.[0];
                if(!f){status.textContent='Оберіть файл.';return;}
                if(f.size>10*1024*1024){status.textContent='Файл більший за 10 МБ. Вивантажуйте помісячно.';return;}
                if(busy)return;
                setBusy(true);file.disabled=start.disabled=true;status.textContent='Читаємо звіт…';
                try{
                    const data=await api('/api/history1c/preview?name='+encodeURIComponent(f.name),{method:'POST',
                        headers:{'Content-Type':'application/octet-stream'},body:f});
                    if(closed)return;preview=data;
                    shopMap=new Map(data.shops.map(x=>[x.id,x.selected]));
                    productMap=new Map(data.products.map(x=>[x.id,x.selected]));
                    excludedKeys=new Set(data.shops.filter(x=>x.excluded).map(x=>x.exclusionKey));
                    excludedView=false;
                    suggestions=window.ViArHistory1CMatch?.build(data)||{shops:new Map(),products:new Map(),limited:false};
                    mappingTab='shop';quickOnly=false;onlyMissing.checked=true;allowUnmapped.checked=false;mappingSearch.value='';mappingPage=0;showPreview();
                }catch(e){status.textContent=e.message;}
                finally{setBusy(false);file.disabled=start.disabled=false;}
            },'history1c-primary');
            status.textContent='';
            box.append(el('h3','Звіт про продаж товарів'),el('p','1С: Покупець → Товар → Документ, гривня, усі покупці та товари. Один аркуш, до 10 МБ. Краще завантажувати по місяцях.'),
                file,start,status);
            body.replaceChildren(box);body.scrollTop=0;
        }
        let mappingTab='shop',mappingPage=0,quickOnly=false,excludedView=false;
        const mappingSearch=el('input'),onlyMissing=el('input'),allowUnmapped=el('input');
        mappingSearch.type='search';mappingSearch.placeholder='Знайти назву / артикул';
        onlyMissing.type=allowUnmapped.type='checkbox';
        function checkLabel(text,check){const l=el('label',undefined,'history1c-check');l.append(check,el('span',text));return l;}
        function showPreview(){
            if(!preview||closed)return;
            const data=preview;
            title.textContent='Перевірка імпорту';description.textContent=data.from+' — '+data.to+' · '+fmt(data.lines)+' рядків у файлі';
            const summary=el('div',undefined,'returns-totals');
            summary.append(stat('Рядки реалізацій',fmt(data.sales)),stat('Рядки повернень',fmt(data.returns)),
                stat('Повтори',fmt(data.duplicate)),stat('Конфлікти в базі',fmt(data.conflicts)),
                stat('Реалізація, кг',fmt(data.soldKg)),stat('Повернення, кг',fmt(data.returnedKg)));
            const note=el('p','','history1c-note');
            const unitDetails=el('details',undefined,'history1c-card history1c-units');
            const unitSummary=el('summary'),unitList=el('div',undefined,'history1c-unit-list');
            unitDetails.append(unitSummary,unitList);
            const mtabs=el('div',undefined,'history1c-nav');
            const shopTab=btn('Покупці',()=>{if(!busy){mappingTab='shop';quickOnly=false;excludedView=false;onlyMissing.checked=true;quickNotice.textContent='';mappingPage=0;draw();}});
            const prodTab=btn('Товари',()=>{if(!busy){mappingTab='product';quickOnly=false;excludedView=false;onlyMissing.checked=true;quickNotice.textContent='';mappingPage=0;draw();}});
            mtabs.append(shopTab,prodTab);
            const controls=el('div',undefined,'history1c-card history1c-map-controls');
            const counts=el('strong'),hints=el('p','','history1c-muted'),quickNotice=el('p','','history1c-ok');
            const quickFilter=btn('Точні пропозиції',()=>{
                if(busy)return;excludedView=false;quickOnly=!quickOnly;mappingPage=0;
                if(quickOnly){onlyMissing.checked=false;mappingSearch.value='';}else{onlyMissing.checked=true;}
                draw();
            });
            const applyQuick=btn('Вибрати точні',()=>{
                if(busy)return;
                const isShop=mappingTab==='shop',map=isShop?shopMap:productMap;
                const items=batchItems(isShop);
                for(const item of items)map.set(item.source.id,item.value);
                excludedView=false;quickOnly=true;onlyMissing.checked=false;mappingSearch.value='';mappingPage=0;
                quickNotice.textContent='Вибрано '+items.length+' відповідностей. Перегляньте їх; запис лише після збереження.';
                draw();
            },'history1c-primary');
            const quickActions=el('div',undefined,'history1c-quick-actions');quickActions.append(quickFilter,applyQuick);
            const exclusionToggle=btn('Виключені',()=>{
                if(busy)return;mappingTab='shop';excludedView=!excludedView;quickOnly=false;
                onlyMissing.checked=!excludedView;mappingSearch.value='';mappingPage=0;quickNotice.textContent='';draw();
            });
            const excludedSummary=el('p','','history1c-muted');
            controls.append(counts,mtabs,excludedSummary,exclusionToggle,hints,quickActions,quickNotice,mappingSearch,checkLabel('Лише незiставлені',onlyMissing));
            exclusionToggle.hidden=data.exclusionVersion!==1;excludedSummary.hidden=data.exclusionVersion!==1;
            if(data.exclusionVersion!==1)controls.append(el('p','Щоб виключати покупців, оновіть сервер до версії 18.4.2.','history1c-note'));
            if(suggestions?.limited)controls.append(el('p','Для великого довідника частину автоматичних підказок вимкнено. Ручний пошук доступний.', 'history1c-note'));
            const list=el('div',undefined,'returns-list'),paging=el('div',undefined,'returns-paging');
            const pprev=btn('←',()=>{mappingPage=Math.max(0,mappingPage-1);draw();});
            const pnext=btn('→',()=>{mappingPage++;draw();});const ptext=el('span');paging.append(pprev,ptext,pnext);
            const footer=el('div',undefined,'history1c-card');
            const commit=btn('Зберегти історію',async()=>{
                if(busy)return;
                if((missingShops()||missingProducts())&&!allowUnmapped.checked){status.textContent='Зіставте записи або підтвердьте збереження незiставлених.';return;}
                setBusy(true);commit.disabled=true;status.textContent='Зберігаємо…';
                try{
                    const result=await api('/api/history1c/commit',{method:'POST',headers:{'Content-Type':'application/json'},
                        body:JSON.stringify({token:data.token,shops:Object.fromEntries(shopMap),products:Object.fromEntries(productMap),
                            acceptUnmapped:allowUnmapped.checked,
                            ...(data.exclusionVersion===1?{exclusions:Object.fromEntries(data.shops.filter(x=>!!x.excluded!==isExcluded(x)).map(x=>[x.id,isExcluded(x)]))}:{})})});
                    if(closed)return;
                    preview=null;
                    const success=el('div',undefined,'history1c-card');
                    success.append(el('h3','Імпорт завершено'),
                        el('p','Нових рядків: '+fmt(result.added)+' · уточнено: '+fmt(result.resolved)+' · повторів: '+fmt(result.duplicate)),
                        el('p','Конфліктів (пропущено): '+fmt(result.conflict)+' · незiставлених: '+fmt(result.unresolved)+
                            ' · поза надійною вибіркою: '+fmt(result.notTrusted)),
                        ...(data.exclusionVersion===1?[el('p','Виключені з аналітики: '+fmt(result.excludedRows)+' рядків цього файлу. Відновлення — в аналітиці 1С.')]:[]),
                        el('p','Робочі замовлення та залишки не змінено. Для уточнення зіставлення завантажте цей самий звіт ще раз.'),
                        btn('Відкрити аналітику',showReport,'history1c-primary'));
                    body.replaceChildren(success);title.textContent='Історія збережена';description.textContent=data.from+' — '+data.to;
                }catch(e){status.textContent=e.message+' Якщо результат невідомий — повторіть перегляд того самого файлу.';}
                finally{setBusy(false);commit.disabled=false;}
            },'history1c-primary');
            footer.append(checkLabel('Зберегти незiставлені рядки окремо (не для автоматичної оцінки)',allowUnmapped),
                commit,status,btn('Інший файл',()=>{if(!busy)showImport();}));
            status.textContent='';
            body.replaceChildren(summary,note,unitDetails,controls,list,paging,footer);
            function isExcluded(x){return data.exclusionVersion===1&&excludedKeys.has(x.exclusionKey);}
            function excludedIds(){return new Set(data.shops.filter(isExcluded).map(x=>x.id));}
            function productActive(x,ids){return !Array.isArray(x.shopIds)||x.shopIds.some(id=>!ids.has(id));}
            function missingShops(){return data.shops.filter(x=>!isExcluded(x)&&!shopMap.get(x.id)).length;}
            function missingProducts(){const ids=excludedIds();return data.products.filter(x=>productActive(x,ids)&&!productMap.get(x.id)).length;}
            function exclusionPrompt(x){
                if(busy||data.exclusionVersion!==1)return;
                const oldTop=body.scrollTop,affected=data.shops.filter(s=>s.exclusionKey===x.exclusionKey);
                const box=el('div',undefined,'history1c-card');
                const cancel=()=>{showPreview();body.scrollTop=oldTop;};
                box.append(el('h3','Виключити покупця?'),el('strong',x.name),
                    el('p','Усі документи з цією назвою (включно з уже імпортованими та майбутніми) не враховуватимуться в аналітиці 1С. Дані залишаться в базі. CRM та замовлення не зміняться.','history1c-note'),
                    el('p',fmt(affected.reduce((n,s)=>n+s.lines,0))+' рядків у цьому файлі'+(affected.length>1?' · '+affected.length+' групи з однаковою назвою. Усі будуть виключені.':'')+'.'),
                    btn('Підтвердити виключення',()=>{
                        if(busy)return;excludedKeys.add(x.exclusionKey);quickOnly=false;excludedView=false;onlyMissing.checked=true;mappingPage=0;showPreview();body.scrollTop=oldTop;
                    },'history1c-exclude'),btn('Скасувати',cancel));
                body.replaceChildren(box);body.scrollTop=0;
            }
            const shopCatalogById=new Map(data.shopCatalog.map(x=>[x.id,x]));
            const productCatalogById=new Map(data.productCatalog.map(x=>[x.article,x]));
            const targetFor=(value,isShop)=>(isShop?shopCatalogById:productCatalogById).get(value);
            const entryFor=(x,isShop)=>(isShop?suggestions?.shops:suggestions?.products)?.get(x.id);
            const valueFor=(c,isShop)=>isShop?c.id:c.article;
            function batchItems(isShop){
                const map=isShop?shopMap:productMap;
                const occupied=isShop?new Set([...map.values()].filter(Boolean)):null;
                const ids=excludedIds();
                return (isShop?data.shops.filter(x=>!isExcluded(x)):data.products.filter(x=>productActive(x,ids))).flatMap(source=>{
                    const value=entryFor(source,isShop)?.quick;
                    return !map.get(source.id)&&value&&targetFor(value,isShop)&&(!occupied||!occupied.has(value))?[{source,value}]:[];
                });
            }
            function unitMismatch(x,target){return !!target&&norm(target.unit)!==norm(x.unit);}
            function drawUnits(){
                const groups=data.products.map(x=>({x,target:targetFor(productMap.get(x.id),false)}));
                const mismatch=groups.filter(({x,target})=>unitMismatch(x,target));
                const mismatchRows=mismatch.reduce((n,{x})=>n+x.lines,0);
                note.textContent='Розбіжності одиниць: '+fmt(mismatchRows)+' · дробові шт: '+fmt(data.fractional)+
                    ' · сума не вказана: '+fmt(data.missingAmounts)+'. Змінені документи та конфлікти пропускаються, не перезаписуються.';
                unitSummary.textContent='Одиниці та дробові шт · '+fmt(mismatchRows)+' рядків з розбіжностями';
                unitDetails.hidden=!mismatchRows&&!data.fractional;
                const affected=groups.filter(({x,target})=>x.fractional||unitMismatch(x,target));
                unitList.replaceChildren(el('p','Одиниці з 1С зберігаються без перерахунку. Розбіжності та дробові шт не використовуються для автоматичної оцінки.','history1c-muted'));
                for(const {x,target} of affected){
                    const c=el('div',undefined,'history1c-unit-row');
                    c.append(el('strong',x.name),el('p','1С: '+x.unit+' · Mini App: '+(target?.unit||'не зіставлено')+
                        ' · '+fmt(x.lines)+' рядків групи'+(x.fractional?' · є дробові шт':'')));
                    unitList.append(c);
                }
            }
            function targetLabel(target,isShop){
                return target.name+(isShop?' · '+target.address+' · '+target.code:' · '+target.article+' · '+target.unit);
            }
            function candidateButton(source,candidate,isShop,onSelect){
                const value=valueFor(candidate,isShop),target=targetFor(value,isShop);
                if(!target)return null;
                const b=btn(undefined,()=>{if(!busy)onSelect(value);},'history1c-suggestion');
                b.append(el('strong',target.name),
                    el('span',isShop?target.address+' · код '+target.code:target.article+' · '+target.unit),
                    el('span',candidate.reason,candidate.strong?'history1c-ok':'history1c-muted'));
                if(isShop&&[...shopMap].some(([id,v])=>id!==source.id&&v===value))
                    b.append(el('span','Вже обрано для іншої групи. Перевірте.','history1c-note'));
                return b;
            }
            function draw(){
                const isShop=mappingTab==='shop',map=isShop?shopMap:productMap;
                const ids=excludedIds(),excluded=data.shops.filter(isExcluded);
                const all=isShop?data.shops.filter(x=>isExcluded(x)===excludedView):data.products.filter(x=>productActive(x,ids));
                excludedSummary.textContent='Виключено: '+excludedKeys.size+' назв · '+fmt(excluded.reduce((n,x)=>n+x.lines,0))+' рядків цього файлу. Зміни лише після збереження. Підсумки вище — весь файл до виключень.';
                exclusionToggle.textContent=excludedView?'← До покупців':'Виключені ('+excludedKeys.size+')';
                exclusionToggle.classList.toggle('history1c-selected',excludedView);
                hints.hidden=quickActions.hidden=excludedView;
                onlyMissing.disabled=excludedView;
                if(excludedView)onlyMissing.checked=false;
                counts.textContent='Не зіставлено: '+missingShops()+' покупців · '+missingProducts()+' товарів';
                shopTab.classList.toggle('history1c-selected',isShop);prodTab.classList.toggle('history1c-selected',!isShop);
                const batch=batchItems(isShop);
                const proposed=all.filter(x=>!map.get(x.id)&&entryFor(x,isShop)?.candidates.length).length;
                const totalExact=all.filter(x=>entryFor(x,isShop)?.quick).length;
                hints.textContent='Є підказки: '+proposed+' · точні для вибору: '+batch.length+'. Інші — перевіряйте вручну.';
                quickFilter.textContent=quickOnly?'Усі записи':'Точні пропозиції ('+totalExact+')';
                quickFilter.classList.toggle('history1c-selected',quickOnly);
                quickFilter.disabled=!totalExact&&!quickOnly;
                quickFilter.setAttribute('aria-pressed',String(quickOnly));
                applyQuick.textContent='Вибрати точні ('+batch.length+')';applyQuick.disabled=!batch.length;
                quickNotice.hidden=!quickNotice.textContent;
                const term=norm(mappingSearch.value);
                const source=all.filter(x=>
                    (!quickOnly||entryFor(x,isShop)?.quick)&&(!onlyMissing.checked||!map.get(x.id))&&
                    (!term||norm(x.name+' '+(x.article||'')).includes(term)));
                const pages=Math.max(1,Math.ceil(source.length/20));mappingPage=Math.min(mappingPage,pages-1);
                list.replaceChildren(...source.slice(mappingPage*20,mappingPage*20+20).map(x=>{
                    const c=el('article',undefined,'returns-card');
                    if(isShop&&excludedView){
                        c.append(el('h3',x.name),el('p',fmt(x.lines)+' рядків · не враховується в аналітиці','history1c-note'),
                            btn('Повернути в аналітику',()=>{if(!busy){excludedKeys.delete(x.exclusionKey);draw();}}));
                        return c;
                    }
                    const value=map.get(x.id),target=targetFor(value,isShop),entry=entryFor(x,isShop);
                    c.append(el('h3',x.name),el('p',fmt(x.lines)+' рядків'+(isShop?'':(' · '+(x.article||'без артикула')+' · '+x.unit))),
                        el('p',target?'→ '+targetLabel(target,isShop):'Не зіставлено',target?'history1c-ok':'history1c-note'));
                    if(isShop&&x.repeatedName)c.append(el('p','Однакова назва · група №'+x.id+' · '+(x.samples||[]).join('; '),'history1c-note'));
                    if(isShop&&target&&[...shopMap].some(([id,v])=>id!==x.id&&v===value))
                        c.append(el('p','Цю точку обрано також для іншої групи. Перевірте.','history1c-note'));
                    if(!isShop&&(x.fractional||unitMismatch(x,target)))c.append(el('p','Перевірте одиницю / дробову кількість','history1c-note'));
                    if(!target&&entry?.candidates.length){
                        const suggestionsBox=el('div',undefined,'history1c-suggestions');
                        suggestionsBox.append(el('p','Можливі відповідності · натисніть для вибору','history1c-muted'));
                        for(const candidate of entry.candidates.slice(0,2)){
                            const button=candidateButton(x,candidate,isShop,v=>{map.set(x.id,v);draw();});
                            if(button)suggestionsBox.append(button);
                        }
                        c.append(suggestionsBox);
                    }
                    const actions=el('div',undefined,'history1c-quick-actions');
                    actions.append(btn(target?'Змінити':'Зіставити',()=>{if(!busy)choose(x,isShop);}));
                    if(isShop&&data.exclusionVersion===1&&!target)actions.append(btn('Виключити',()=>exclusionPrompt(x),'history1c-exclude'));
                    else actions.classList.add('history1c-single-action');
                    c.append(actions);
                    return c;
                }));
                if(!source.length)list.append(el('p','Немає записів за фільтром.','history1c-muted'));
                pprev.disabled=mappingPage===0;pnext.disabled=mappingPage+1>=pages;
                ptext.textContent=(mappingPage+1)+' / '+pages;paging.hidden=pages<=1;
                drawUnits();
            }
            function choose(source,isShop){
                const oldTop=body.scrollTop;const map=isShop?shopMap:productMap;
                const catalog=isShop?data.shopCatalog:data.productCatalog;
                const find=el('input');find.type='search';find.placeholder='Назва, адреса, код або артикул';
                const section=el('div',undefined,'history1c-card'),matches=el('div',undefined,'history1c-choices');
                function done(value){if(busy)return;map.set(source.id,value);showPreview();body.scrollTop=oldTop;}
                section.append(btn('← До зіставлення',()=>{showPreview();body.scrollTop=oldTop;}),el('h3',source.name),
                    ...(isShop&&source.repeatedName?[el('p','Група №'+source.id+' · '+(source.samples||[]).join('; '),'history1c-note')]:[]));
                const entry=entryFor(source,isShop);
                if(entry?.candidates.length){
                    const box=el('div',undefined,'history1c-suggestions');
                    box.append(el('p','Рекомендовані варіанти','history1c-muted'));
                    for(const candidate of entry.candidates){const b=candidateButton(source,candidate,isShop,done);if(b)box.append(b);}
                    section.append(box);
                }
                section.append(find,btn('Залишити без зіставлення',()=>done(isShop?0:'')));
                if(isShop&&data.exclusionVersion===1)section.append(btn('Виключити з аналітики',()=>exclusionPrompt(source),'history1c-exclude'));
                section.append(matches);
                body.replaceChildren(section);body.scrollTop=0;
                function filter(){
                    const term=norm(find.value),matcher=window.ViArHistory1CMatch;
                    let results=catalog.filter(x=>!term||(matcher?matcher.searchMatch(term,x,isShop):norm(x.name+' '+(x.address||'')+' '+(x.code||x.article||'')).includes(term)));
                    matches.replaceChildren(el('p',results.length>40?'Уточніть пошук · показано перші 40':fmt(results.length)+' збігів','history1c-muted'));
                    for(const target of results.slice(0,40))matches.append(btn(targetLabel(target,isShop),
                        ()=>done(isShop?target.id:target.article),'history1c-choice'));
                }
                find.oninput=filter;
                find.value=isShop?source.name.split(/\s+/)[0]:(source.article||source.name.split(/\s+/)[0]);
                filter();find.focus();
            }
            mappingSearch.oninput=onlyMissing.onchange=()=>{if(!busy){mappingPage=0;draw();}};
            draw();
        }
        api('/api/team/access').then(a=>{
            if(closed)return;
            if(!a.manager){body.replaceChildren(el('p','Немає доступу.'));return;}
            owner=!!a.owner;importBtn.hidden=!owner;showReport();
        }).catch(e=>{if(!closed)body.replaceChildren(el('p',e.message));});
        back.focus();
    }
    window.ViArHistory1C={open};
})();
