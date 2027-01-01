'use strict';
// One embedded copy keeps the album usable over file:// and from a web server.
const $ = id => document.getElementById(id);
const data = JSON.parse($('album-data').textContent);
const current = data.stages.at(-1).id;
const names = new Map(data.stages.map(s => [s.id, 'V' + Number(s.tag) + ' · ' + s.short]));
names.set('04-dau-tich', 'Dấu tích ban đầu');
names.set('05-moc-git', 'Mốc Git đầu tiên');
let selected = current;
let viewed = [], position = 0, sourceButton = null;
const dialog = $('lightbox');

function add(parent, tag, text) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  parent.append(element);
  return element;
}

function photo(parent, item, all) {
  const figure = add(parent, 'figure');
  const button = add(figure, 'button');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  const img = add(button, 'img');
  img.loading = 'lazy';
  img.alt = item.title + ', ' + names.get(item.stage);
  img.width = item.size[0];
  img.height = item.size[1];
  img.src = item.thumb;
  button.addEventListener('click', () => {
    sourceButton = button;
    viewed = all;
    show(all.indexOf(item));
  });
  return add(figure, 'figcaption');
}

function grid() {
  const list = data.photos.filter(p => selected === 'all' || selected === p.stage);
  const grid = $('grid');
  grid.replaceChildren();
  for (const item of list) {
    const caption = photo(grid, item, list);
    add(caption, 'b', item.title);
    add(caption, 'small', selected === 'all' ? names.get(item.stage) : item.kind);
  }
  $('count').textContent = list.length + ' ảnh';
  for (const button of document.querySelectorAll('[data-filter]')) {
    button.setAttribute('aria-pressed', button.dataset.filter === selected);
  }
}

function compare() {
  const scene = $('scene').value;
  const row = $('compare');
  const pairs = data.stages.map(s => data.photos.find(p => p.stage === s.id && p.scene === scene));
  const available = pairs.filter(Boolean);
  row.replaceChildren();
  pairs.forEach((item, i) => {
    const stage = data.stages[i];
    let caption;
    if (item) caption = photo(row, item, available);
    else {
      const figure = add(row, 'figure');
      add(figure, 'div', 'Không có ảnh lưu của cảnh này.').className = 'empty';
      caption = add(figure, 'figcaption');
    }
    add(caption, 'b', names.get(stage.id));
    add(caption, 'small', stage.date);
  });
}

function show(index) {
  position = (index + viewed.length) % viewed.length;
  const item = viewed[position];
  const img = $('lightimg');
  img.alt = item.title + ', ' + names.get(item.stage);
  [img.width, img.height] = item.size;
  img.src = item.file;
  $('lighttitle').textContent = item.title;
  $('lightnote').textContent = item.note;
  $('lightkind').textContent = names.get(item.stage) + ' · ' + item.kind + ' · ' + item.size.join(' × ');
  $('lightcount').textContent = (position + 1) + ' / ' + viewed.length;
  $('download').href = item.file;
  $('source').textContent = item.source;
  $('hash').textContent = item.sha256;
  $('metadata').open = false;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

for (const button of document.querySelectorAll('[data-filter]')) {
  button.addEventListener('click', () => {selected = button.dataset.filter; grid();});
}
$('latest').addEventListener('click', () => {selected = current; grid();});
$('scene').addEventListener('change', compare);
$('close').addEventListener('click', () => dialog.close());
$('prev').addEventListener('click', () => show(position - 1));
$('next').addEventListener('click', () => show(position + 1));
dialog.addEventListener('close', () => sourceButton?.focus({preventScroll:true}));
dialog.addEventListener('click', e => {
  if (e.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom) dialog.close();
});
dialog.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  show(position + (e.key === 'ArrowLeft' ? -1 : 1));
});
let finger;
$('lightimg').addEventListener('pointerdown', e => {finger = e.isPrimary ? [e.pointerId, e.clientX, e.clientY] : null;});
$('lightimg').addEventListener('pointercancel', () => {finger = null;});
// Reserve horizontal swipes for the album. Let native scrolling and pinch zoom
// handle other gestures so the browser never treats a swipe as a page fling.
$('lightimg').addEventListener('touchmove', e => {
  if (!finger || e.touches.length !== 1 || !e.cancelable) return;
  const touch = e.touches[0];
  const dx = Math.abs(touch.clientX - finger[1]);
  if (dx > Math.abs(touch.clientY - finger[2]) * 1.5) e.preventDefault();
}, {passive:false});
$('lightimg').addEventListener('pointerup', e => {
  if (e.pointerType !== 'touch' || finger?.[0] !== e.pointerId) return;
  const dx = e.clientX - finger[1], dy = e.clientY - finger[2];
  if (Math.abs(dx) > Math.max(48, Math.abs(dy) * 1.5)) show(position + (dx < 0 ? 1 : -1));
  finger = null;
});
grid();
compare();
