(()=>{
'use strict';
const tg=window.Telegram?.WebApp;
if(!tg?.initData || Number(tg.initDataUnsafe?.user?.id)!==564525966)return;
const menu=document.getElementById('crmMenu');
if(!menu)return;
const supported=()=>typeof tg.requestFullscreen==='function' && typeof tg.exitFullscreen==='function' && (typeof tg.isVersionAtLeast!=='function'||tg.isVersionAtLeast('8.0'));
let status='Запит ще не виконано', pending=false, timer;
const button=document.createElement('button');button.type='button';
const diag=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Діагностика повноекранного режиму';const info=document.createElement('pre');info.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;padding:8px';diag.append(summary,info);menu.append(button,diag);
const style=document.createElement('style');style.textContent=`html.viar-fullscreen body{padding-top:var(--viar-top,0px);padding-left:var(--viar-left,0px);padding-right:var(--viar-right,0px)}html.viar-fullscreen .sticky-top-panel{top:var(--viar-top,0px)}html.viar-fullscreen .crm-bottom-nav{bottom:var(--viar-bottom,0px);left:var(--viar-left,0px);right:var(--viar-right,0px);transform:none;margin-inline:auto;width:auto;max-width:850px;box-sizing:border-box}html.viar-fullscreen .pb-panel{padding-top:max(12px,var(--viar-top,0px));padding-bottom:max(12px,var(--viar-bottom,0px));padding-left:max(16px,var(--viar-left,0px));padding-right:max(16px,var(--viar-right,0px))}.viar-fs-catalog{font-size:13px!important;min-width:44px;flex-shrink:0}`;document.head.append(style);
const buttons=[button];
function render(){const active=tg.isFullscreen===true;const root=document.documentElement;root.classList.toggle('viar-fullscreen',active);for(const side of ['top','right','bottom','left']){const n=Number(tg.safeAreaInset?.[side]||0)+Number(tg.contentSafeAreaInset?.[side]||0);root.style.setProperty('--viar-'+side,Math.max(0,n)+'px');}for(const b of buttons){b.textContent=pending?'Очікування…':active?'Згорнути екран':'На весь екран';b.disabled=pending;}info.textContent=`Telegram API: ${tg.version||'—'}\nПлатформа: ${tg.platform||'—'}\nВікно: ${innerWidth} × ${innerHeight}\nЕкран: ${screen.width} × ${screen.height}\nAPI доступний: ${supported()?'так':'ні'}\nПовноекранний: ${active?'так':'ні'}\nРезультат: ${status}`;}
function finish(message){clearTimeout(timer);pending=false;status=message;render();}
function toggle(){if(pending)return;if(!supported()){finish('UNSUPPORTED: API недоступний');diag.open=true;return;}pending=true;status='Запит надіслано';render();timer=setTimeout(()=>finish('Немає підтвердження від Telegram. Спробуйте вручну.'),5000);try{if(tg.isFullscreen)tg.exitFullscreen();else tg.requestFullscreen();}catch(e){finish(String(e?.message||e));}}
button.addEventListener('click',toggle);
if(typeof tg.onEvent==='function'){tg.onEvent('fullscreenChanged',()=>finish(tg.isFullscreen?'Успішно: повноекранний режим':'Звичайний режим'));tg.onEvent('fullscreenFailed',e=>{finish(e?.error||'UNKNOWN');diag.open=true;});for(const name of ['safeAreaChanged','contentSafeAreaChanged','viewportChanged'])tg.onEvent(name,render);}
window.addEventListener('resize',render);
const header=document.querySelector('.pb-panel header');if(header){const b=document.createElement('button');b.type='button';b.className='viar-fs-catalog';b.addEventListener('click',toggle);header.append(b);buttons.push(b);}
render();
// Auto request on likely tablets; phones retain normal startup and manual toggle.
const tablet=/iPad/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)||(/Android/i.test(navigator.userAgent)&&!/Mobile/i.test(navigator.userAgent))||(navigator.maxTouchPoints>0&&Math.min(screen.width,screen.height)>=600);
if(tablet&&supported()&&!tg.isFullscreen)setTimeout(()=>{if(!tg.isFullscreen&&!pending)toggle();},500);
})();
