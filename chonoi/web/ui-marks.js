// Small ink drawings for the river HUD. Paths are local artwork in a 24×24 grid.
const paths = {
  day: ['M2 15h20M4 18q4 2 8 0t8 0M7 14a5 5 0 0 1 10 0M12 3v2M4 6l2 2M20 6l-2 2M2 11h2M20 11h2'],
  night: ['M17 4a8 8 0 0 1-11 10 8 8 0 1 0 11-10ZM4 3v5m-2-2.5h4M10 8v3m-1.5-1.5h3'],
  coin: ['M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9h6v6H9Z','M5.5 12A6.5 6.5 0 0 1 12 5.5'],
  heart: ['M12 21 3.8 13C-2 6 7 0 12 7c5-7 14-1 8.2 6Z'],
  star: ['m12 2 3 6.5 7 .8-5.2 5 1.4 7L12 18l-6.2 3.3 1.4-7-5.2-5 7-.8Z'],
  boat: ['M2 14q10 3 20-1l-4 6H7Zm3 0v-4l4-4h6l3 4v4m-13-4h13M13 6V2M5 22q4-2 7-1t8 0'],
  basket: ['M3 9h18l-3 11H6ZM2 9h20M7 9l4-6m6 6-4-6M6 14h12M9 10l1 9m5-9-1 9'],
  pause: ['M8 5v14m8-14v14'],
  caution: ['M10 5q2-4 4 0l8 14q1 2-2 2H4q-3 0-2-2ZM12 9v5m0 3v.2'],
  clock: ['M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2'],
  ticket: ['M5 3h14v18l-4-2-3 2-3-2-4 2Zm4 5h6m-6 4h6'],
  pot: ['M4 11h16v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Zm-3 2h3m16 0h3M3 8h18M10 5q2-3 4 0'],
  help: ['M7 8a5 5 0 0 1 10 0c0 4-5 4-5 7m0 4v.4'],
  check: ['m4 12 5 5L20 6'],
  close: ['M5 5l14 14M5 19 19 5'],
  next: ['M4 12h16m-7-7 7 7-7 7'],
  down: ['M5 9l7 7 7-7'],
};
export function mark(key, parent) {
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('focusable','false');
  svg.setAttribute('aria-hidden','true');svg.setAttribute('class','mark mark-'+key);
  for (const stroke of paths[key]) {
    const path=document.createElementNS(ns,'path');path.setAttribute('d',stroke);svg.append(path);
  }
  parent?.append(svg);
  return svg;
}
export function keycap(parent,label) {
  const cap=document.createElement('kbd');cap.textContent=label;parent.append(cap);
  return cap;
}
export function shortcut(parent,label,key) {
  const group=document.createElement('span');group.className='shortcut';
  group.append(label);keycap(group,key);parent.append(group);return group;
}
export function populateMarks(scope) {
  for(const node of scope.querySelectorAll('[data-mark]'))node.prepend(mark(node.dataset.mark));
}
