const data=JSON.parse(document.getElementById('album-data').textContent);
const stageNames=Object.fromEntries([...data.stages.map(s=>[s.id,s.short]),['04-dau-tich','Dấu tích ban đầu'],['05-moc-git','Mốc Git đầu tiên']]);
let selected='all',current=0,lastFocus;
const $=id=>document.getElementById(id), safe=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photoButton=p=>'<button data-index="'+data.photos.indexOf(p)+'" aria-label="Xem ảnh '+safe(p.title)+' · '+safe(stageNames[p.stage])+'"><img src="'+p.thumb+'" alt="'+safe(p.title)+' · '+safe(stageNames[p.stage])+'" loading="lazy" width="960" height="540"></button>';
function grid(){
 const items=data.photos.filter(p=>selected==='all'||p.stage===selected);
 $('count').textContent=items.length+' ảnh';
 $('grid').innerHTML=items.map(p=>'<figure class="photo">'+photoButton(p)+'<figcaption><h3>'+safe(p.title)+'</h3><p>'+safe(stageNames[p.stage])+' · '+p.kind+'</p></figcaption></figure>').join('');
 document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.filter===selected));
}
function compare(){
 const scene=$('scene').value;
 $('compare').innerHTML=data.stages.map(s=>{
  const p=data.photos.find(p=>p.stage===s.id&&p.scene===scene);
  return '<figure>'+(p?photoButton(p):'<div class="empty">Chưa tìm được ảnh gốc của cảnh này.</div>')+'<figcaption><b>'+safe(s.short)+'</b><span>'+safe(s.date)+'</span></figcaption></figure>';
 }).join('');
}
function show(index){
 current=(index+data.photos.length)%data.photos.length;
 const p=data.photos[current];$('lightimg').src=p.file;$('lightimg').alt=p.title+' · '+stageNames[p.stage];$('lighttitle').textContent=p.title;$('lightnote').textContent=p.note;$('lightkind').textContent=stageNames[p.stage]+' · '+p.kind+' · '+p.size.join(' × ');$('lightcount').textContent=(current+1)+' / '+data.photos.length;$('download').href=p.file;$('source').textContent=p.source;$('hash').textContent=p.sha256;
 if(!$('lightbox').open){lastFocus=document.activeElement;$('lightbox').showModal()}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-index]');if(b){show(+b.dataset.index);return}
 const tab=e.target.closest('[data-filter]');if(tab){selected=tab.dataset.filter;grid()}
});
$('scene').addEventListener('change',compare);
$('close').addEventListener('click',()=>$('lightbox').close());
$('prev').addEventListener('click',()=>show(current-1));$('next').addEventListener('click',()=>show(current+1));
$('lightbox').addEventListener('close',()=>{lastFocus?.focus()});
$('lightbox').addEventListener('click',e=>{if(e.target===$('lightbox')){const r=$('lightbox').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('lightbox').close()}});
document.addEventListener('keydown',e=>{if(!$('lightbox').open)return;if(e.key==='ArrowRight'){e.preventDefault();show(current+1)}if(e.key==='ArrowLeft'){e.preventDefault();show(current-1)}});
grid();compare();

