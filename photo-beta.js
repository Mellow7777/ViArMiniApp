(()=>{
const tg=window.Telegram?.WebApp;if(Number(tg?.initDataUnsafe?.user?.id)!==564525966||!tg.initData)return;
const base=API_BASE_URL+'/api/crm/photo-beta', headers={'X-Telegram-Init-Data':tg.initData};
const menu=document.getElementById('crmMenu');if(!menu)return;
const btn=document.createElement('button');btn.type='button';btn.textContent='📸 Каталог товарів · Beta';menu.append(btn);
const panel=document.createElement('section');panel.className='pb-panel';panel.hidden=true;panel.innerHTML='<header><button type="button" data-close>← Назад</button><strong>Каталог товарів · Beta</strong></header><div class="pb-body"></div>';document.body.append(panel);
const body=panel.querySelector('.pb-body');let items=[], group=[], index=0, photo=0, seq=0, url=null, start=0;
function clear(){seq++;if(url){URL.revokeObjectURL(url);url=null;}body.replaceChildren();}
function el(tag,text){const x=document.createElement(tag);x.textContent=text;return x;}
function button(text,fn){const b=el('button',text);b.type='button';b.onclick=fn;return b;}
function close(){clear();panel.hidden=true;}
panel.querySelector('[data-close]').onclick=close;
async function open(){panel.hidden=false;clear();body.append(el('p','Завантаження…'));try{const r=await fetch(base,{headers,cache:'no-store'});if(!r.ok)throw Error(r.status);items=await r.json();if(!panel.hidden)categories();}catch(e){if(!panel.hidden){clear();body.append(el('p','Не вдалося відкрити каталог: '+e.message));}}}
btn.onclick=open;
function categories(){clear();body.append(el('h2','Оберіть категорію'));for(const cat of [...new Set(items.map(p=>p.category||'Інше'))].sort()){const list=items.filter(p=>(p.category||'Інше')===cat);body.append(button(cat+' · '+list.length,()=>{group=list;listing();}));}}
function listing(){clear();body.append(button('← Категорії',categories));group.forEach((p,i)=>body.append(button(p.name+' · '+(p.photos.length?'📷 '+p.photos.length:'Без фото'),()=>{index=i;photo=0;show();})));}
function step(d){const p=group[index];if(d>0&&photo+1<p.photos.length)photo++;else if(d<0&&photo>0)photo--;else{index=(index+d+group.length)%group.length;photo=d<0?Math.max(0,group[index].photos.length-1):0;}show();}
async function show(){clear();const ticket=seq,p=group[index];body.append(button('← Список товарів',listing));const frame=el('div','Фото незабаром');frame.className='pb-frame';body.append(frame,el('h2',p.name),el('p','Артикул: '+p.article+' · '+(index+1)+' / '+group.length+' · '+(p.isAvailable?'В наявності':'Немає в наявності')));const controls=el('div','');controls.className='pb-controls';controls.append(button('←',()=>step(-1)),el('span',p.photos.length?(photo+1)+' / '+p.photos.length:'0 фото'),button('→',()=>step(1)));body.append(controls);frame.addEventListener('touchstart',e=>{start=e.changedTouches[0].clientX},{passive:true});frame.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-start;if(Math.abs(dx)>45)step(dx<0?1:-1)},{passive:true});if(!p.photos.length)return;frame.textContent='Завантаження фото…';try{const r=await fetch(base+'/'+p.id+'/'+encodeURIComponent(p.photos[photo]),{headers});if(!r.ok)throw Error(r.status);const blob=await r.blob();if(ticket!==seq)return;url=URL.createObjectURL(blob);const img=document.createElement('img');img.alt=p.name;img.src=url;frame.replaceChildren(img);}catch(e){if(ticket===seq)frame.textContent='Фото недоступне';}}
})();