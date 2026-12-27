/* Suggestions only. No automatic writes or changes to catalog / units. */
(() => {
    'use strict';
    const generic=new Set(['фоп','тов','ооо','чп','пп','ип','магазин','маг','кафе','торговая','торгова','точка',
        'вул','ул','улица','вулиця','просп','проспект','пров','переулок','бульв','бульвар','б','шосе','шоссе','ш','буд','будинок','дом','д',
        'м','г','с','смт','п','пос','город','місто','село','запоріжжя','запорожье']);
    const norm=s=>String(s??'').normalize('NFKC').toLocaleLowerCase('uk').replace(/['’`]/g,'');
    const tokens=s=>norm(s).match(/[\p{L}\p{N}]+/gu)||[];
    const words=s=>tokens(s).filter(w=>/^\p{L}+$/u.test(w)&&w.length>=3&&!generic.has(w));
    const fold=w=>w.replace(/[іїы]/g,'и').replace(/є/g,'е').replace(/ё/g,'е').replace(/ґ/g,'г');
    const set=a=>new Set(a);
    function close(a,b){
        if(a===b)return true;
        a=fold(a);b=fold(b);
        if(a===b)return true;
        if(Math.min(a.length,b.length)<5)return false;
        // Truncated 1C labels or a single typo. Never used for the strong batch.
        if(a.startsWith(b)||b.startsWith(a))return Math.abs(a.length-b.length)<=4;
        if(Math.abs(a.length-b.length)>1)return false;
        let i=0,j=0,errors=0;
        while(i<a.length&&j<b.length){
            if(a[i]===b[j]){i++;j++;continue;}
            if(++errors>1)return false;
            if(a.length>b.length)i++;else if(b.length>a.length)j++;else{i++;j++;}
        }
        return errors+(a.length-i)+(b.length-j)<=1;
    }
    const houseKey=(num,suffix='')=>num.split('/').map(x=>String(Number(x))).join('/')+suffix.toLocaleLowerCase('uk');
    function sourceAddress(s){
        const text=norm(s);const m=text.match(/(\d{1,5}(?:\/\d{1,4})?)(?:[-\s]*([а-яіїєґa-z]))?[\s.,;)"»]*$/iu);
        if(!m)return {house:'',street:words(s).at(-1)||''};
        const before=text.slice(0,m.index);
        return {house:houseKey(m[1],m[2]),street:words(before).at(-1)||''};
    }
    function addressHouses(address){
        const s=norm(address),result=[];
        const rx=/(\d{1,5}(?:\/\d{1,4})?)(?:[-\s]*([а-яіїєґa-z]))?(?=$|[\s,.;)"»])/giu;
        for(const m of s.matchAll(rx)){
            // Avoid taking the tail of a longer number.
            if(m.index>0&&/\d/.test(s[m.index-1]))continue;
            const preceding=words(s.slice(0,m.index));
            result.push({house:houseKey(m[1],m[2]),street:preceding.at(-1)||''});
        }
        return result;
    }
    function initials(ts,first){
        const i=ts.indexOf(first);if(i<0)return [];
        const a=[];
        for(let j=i+1;j<ts.length&&a.length<2&&/^\p{L}$/u.test(ts[j]);j++)a.push(ts[j]);
        return a;
    }
    function shopInfo(x){
        const name=words(x.name),nt=tokens(x.name);
        const aw=words(x.address);
        return {x,name,first:name[0]||'',initials:initials(nt,name[0]),aw,awSet:set(aw),houses:addressHouses(x.address)};
    }
    function scoreShop(source,target){
        const sw=source.words,first=target.first;
        if(!first)return null;
        const firstExact=source.wordSet.has(first);
        const fullName=firstExact&&target.name.every(w=>source.wordSet.has(w));
        const firstClose=firstExact||sw.some(w=>close(w,first));
        const si=initials(source.tokens,first),ti=target.initials;
        const initialConflict=si.length>0&&ti.length>0&&si.some((w,i)=>ti[i]&&w!==ti[i]);
        const street=source.address.street,house=source.address.house;
        // A street name must not simply be the customer's surname or a generic label.
        const streetDistinct=street.length>=4&&!target.name.includes(street);
        const exactStreetHouse=!!house&&streetDistinct&&target.houses.some(h=>h.house===house&&h.street===street);
        const exactStreet=streetDistinct&&target.awSet.has(street);
        const sameHouse=!!house&&target.houses.some(h=>h.house===house);
        const closeStreet=streetDistinct&&target.aw.some(w=>close(street,w));
        let score=fullName?48:firstExact?34:firstClose?24:0;
        if(initialConflict)score-=16;
        if(exactStreetHouse)score+=52;
        else if(exactStreet)score+=28;
        else if(closeStreet&&firstClose)score+=17;
        if(!exactStreetHouse&&sameHouse&&firstClose)score+=9;
        // Name-only and address-only matches remain proposals, not batch assignments.
        if(score<28||(!firstClose&&!exactStreetHouse))return null;
        const strong=fullName&&!initialConflict&&exactStreetHouse;
        const reason=strong?'Назва + вулиця + номер будинку':
            exactStreetHouse?'Вулиця + номер; перевірте покупця':
            exactStreet&&house&&!sameHouse?'Назва / вулиця; номер не збігається':
            exactStreet?'Назва / вулиця; перевірте адресу':
            closeStreet&&firstClose?'Схожа назва й адреса':
            initialConflict?'Схоже прізвище; ініціали різні':
            'Схожа назва; перевірте адресу';
        return {id:target.x.id,score,strong,reason};
    }
    const productCore=s=>tokens(String(s??'').replace(/,?\s*арт\.\s*[^()]+?(?=\s*\((?:кг|шт)\)\s*$)/iu,'').replace(/\((?:кг|шт)\)\s*$/iu,'')).join(' ');
    function scoreProduct(source,target){
        const a=source.core,b=target.core;
        if(!a||!b)return null;
        const exact=a===b;
        const aw=source.words,bw=target.words;
        const common=aw.filter(w=>bw.includes(w)||bw.some(x=>close(w,x))).length;
        const similarity=2*common/Math.max(1,aw.length+bw.length);
        if(!exact&&(common===0||similarity<0.55))return null;
        const unitOk=norm(source.x.unit).trim()===norm(target.x.unit).trim();
        return {article:target.x.article,score:exact?(unitOk?100:94):Math.round(35+similarity*45)+(unitOk?4:0),
            strong:exact&&unitOk&&!source.x.article,
            reason:exact?(unitOk?'Повна назва + одиниця':'Повна назва; одиниця різна'):'Схожа назва; перевірте артикул'};
    }
    function build(data){
        const shopCatalog=(data.shopCatalog||[]).map(shopInfo);
        const productCatalog=(data.productCatalog||[]).map(x=>({x,core:productCore(x.name),words:tokens(productCore(x.name))}));
        const nameCounts=new Map();
        for(const x of data.shops||[]){const key=tokens(x.name).join(' ');nameCounts.set(key,(nameCounts.get(key)||0)+1);}
        const occupied=new Set((data.shops||[]).map(x=>x.selected).filter(Boolean));
        const shops=new Map(),products=new Map(),quickTargets=new Map();
        // Cap the initial ranking cost for unusually large catalogs; manual search is always available.
        const maxPairs=600000;
        const shopPairCount=(data.shops||[]).filter(x=>!x.selected).length*shopCatalog.length;
        const productPairCount=(data.products||[]).filter(x=>!x.selected).length*productCatalog.length;
        const rankShops=shopPairCount<=maxPairs,rankProducts=productPairCount<=maxPairs;
        for(const x of data.shops||[]){
            if(x.selected||!rankShops)continue;
            const sw=words(x.name),source={words:sw,wordSet:set(sw),tokens:tokens(x.name),address:sourceAddress(x.name)};
            const list=shopCatalog.map(t=>scoreShop(source,t)).filter(Boolean).sort((a,b)=>b.score-a.score||a.id-b.id);
            const top=list[0],second=list[1],repeated=x.repeatedName||nameCounts.get(tokens(x.name).join(' '))>1;
            const quick=top?.strong&&!repeated&&!occupied.has(top.id)&&(!second||top.score-second.score>=10)?top.id:0;
            shops.set(x.id,{candidates:list.slice(0,5),quick});
            if(quick)quickTargets.set(quick,(quickTargets.get(quick)||0)+1);
        }
        // Repeated source target suggests aliases or ambiguous customers: review one by one.
        for(const entry of shops.values())if(entry.quick&&quickTargets.get(entry.quick)!==1)entry.quick=0;
        for(const x of data.products||[]){
            if(x.selected||!rankProducts)continue;
            const core=productCore(x.name);const source={x,core,words:tokens(core)};
            const list=productCatalog.map(t=>scoreProduct(source,t)).filter(Boolean)
                .sort((a,b)=>b.score-a.score||String(a.article).localeCompare(String(b.article)));
            const top=list[0],second=list[1];
            const quick=top?.strong&&(!second||top.score-second.score>=10)?top.article:'';
            products.set(x.id,{candidates:list.slice(0,5),quick});
        }
        return {shops,products,limited:!rankShops||!rankProducts};
    }
    function searchMatch(query,target,isShop){
        const qs=tokens(query).map(fold);
        if(!qs.length)return true;
        const hay=tokens(target.name+' '+(target.address||'')+' '+(isShop?target.code:target.article)).map(fold);
        return qs.every(w=>hay.some(t=>t.includes(w)));
    }
    const api={build,searchMatch,productCore};
    if(typeof window!=='undefined')window.ViArHistory1CMatch=api;
    if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
