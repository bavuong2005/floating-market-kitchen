// All coordinates are CSS pixels. Keep the world projection independent of the HUD.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export function overlaps(a, b, space = 0) {
  return a.x < b.x + b.w + space && a.x + a.w + space > b.x &&
    a.y < b.y + b.h + space && a.y + a.h + space > b.y;
}

export function faceExclusions(faces) {
  return Object.values(faces).filter(f => f && Number.isFinite(f.x)).map(f => ({
    x: f.x - 1, y: f.y - 1, w: f.w + 2, h: f.h + 2,
  }));
}

// A table can have a full order or a compact seat number. Prefer the full
// order near its customer. Never stack two orders, even when zoomed in.
export function placeOrders(orders, bounds, exclusions = []) {
  const occupied = [...exclusions];
  const result = new Map();
  for (const order of orders) {
    const {x, y, id} = order;
    for (const size of [order, order.compact]) {
      if (!size || size.w > bounds.w || size.h > bounds.h) continue;
      const {w,h} = size;
      const left = bounds.x, right = left + bounds.w - w;
      const top = bounds.y, bottom = top + bounds.h - h;
      const targetX = x - w/2, targetY = y - h;
      const xs = [targetX, left, right], ys = [targetY, top, bottom];
      // Nearest valid rectangle touches the ideal point, the viewport or an
      // obstacle edge. Test those edges only, including corners of two obstacles.
      for (const b of occupied) {
        xs.push(b.x - 5 - w, b.x + b.w + 5);
        ys.push(b.y - 5 - h, b.y + b.h + 5);
      }
      const unique = points => [...new Set(points)];
      const horizontal = unique(xs.map(v => clamp(v,left,right)));
      const vertical = unique(ys.map(v => clamp(v,top,bottom)));
      let best, cost = Infinity;
      for (const py of vertical) for (const px of horizontal) {
        const dx = px-targetX, dy = py-targetY;
        const score = dx*dx + dy*dy*1.45 + (dy > 10 ? 500 : 0)
          + (dy < -h ? 4200 : 0);
        if (score >= cost) continue;
        const candidate = {x:px,y:py,w,h};
        if (occupied.some(b => overlaps(candidate,b,4))) continue;
        best = candidate;
        cost = score;
      }
      if (!best) continue;
      if (size === order && order.compact && cost > 180*180) continue;
      occupied.push(best);
      result.set(id,{...best, compact:size !== order});
      break;
    }
  }
  return result;
}

export function createOrderLayout(root) {
  const rect = node => {
    const {x,y,width:w,height:h}=node.getBoundingClientRect();
    return {x,y,w,h};
  };
  const selector=hudSelector+',#toast,#error';
  const blockers = [...document.querySelectorAll(selector)];
  let dirty = true, fixed = [], previous = '';
  const observer = new ResizeObserver(() => { dirty = true });
  for(const node of blockers) observer.observe(node);
  window.addEventListener('resize',()=>{dirty=true});
  let sizes = new WeakMap();
  document.fonts.ready.then(()=>{sizes=new WeakMap();dirty=true});
  function measure(node) {
    const key = node.dataset.sizeKey;
    let size = sizes.get(node);
    if (size?.key === key) return size;
    node.classList.remove('collapsed');
    size = {key,w:node.offsetWidth,h:node.offsetHeight};
    if(node.classList.contains('order-open')) {
      node.classList.add('collapsed');
      size.compact = {w:node.offsetWidth,h:node.offsetHeight};
    }
    sizes.set(node,size);
    return size;
  }
  return function layout(orders,faces,notificationsMoved=false) {
    if(notificationsMoved)dirty=true;
    if (!orders.length) {previous='';return}
    const obstacles = faceExclusions(faces);
    const key = [innerWidth,innerHeight, ...orders.flatMap(o => [o.id,o.node.dataset.sizeKey,Math.round(o.x),Math.round(o.y)]),
      ...obstacles.flatMap(f=>[Math.round(f.x),Math.round(f.y),Math.round(f.w),Math.round(f.h)])].join('|');
    if (!dirty && previous === key) return;
    if (dirty) fixed = blockers.map(rect).filter(b=>b.w && b.h);
    previous = key;
    dirty = false;
    const {x,y,w,h}=rect(root);
    const items = orders.map(o=>({...o,...measure(o.node)}));
    const slots = placeOrders(items,{x:x+6,y:y+6,w:w-12,h:h-12},[...obstacles,...fixed]);
    for(const o of items) {
      const slot=slots.get(o.id), node=o.node;
      node.style.visibility = slot ? '' : 'hidden';
      if (!slot) continue; // The ticket list remains accessible in a full-screen overlay.
      node.classList.toggle('collapsed',slot.compact);
      node.style.left=Math.round(slot.x-x)+'px';
      node.style.top=Math.round(slot.y-y)+'px';
      node.style.setProperty('--tip',clamp(o.x-slot.x,10,slot.w-10)+'px');
      const anchored=Math.abs(slot.y+slot.h-o.y)<12 && Math.abs(slot.x+slot.w/2-o.x)<slot.w/2;
      node.classList.toggle('anchored',anchored);
      if (o.node.dataset.orderKey) node.setAttribute('aria-expanded',String(node.classList.contains('order-open')&&!slot.compact));
    }
  };
}

// A persistent checkpoint warning must also leave the oxygen gauge, service
// buttons and the player's face legible. Alerts go first, then order numbers.
const hudSelector='.day-badge,.wallet,#pause,#save-status,#connection,#ticket-panel,#tickets,#walkup,#stove-dock,#stove-panel,#basket,#context,#hint,#touch-controls>*,#market,#river-status,#goal';
export function createNoticeLayout(){
  const messages=['error','toast'].map(id=>document.getElementById(id));
  const controls=[...document.querySelectorAll(hudSelector)];
  let dirty=true,previous='',fixed=[],positions=[];
  const observer=new ResizeObserver(()=>{dirty=true});
  for(const node of [...controls,...messages])observer.observe(node);
  window.addEventListener('resize',()=>{dirty=true});
  return function layout(faces){
    if(messages.every(node=>node.hidden)){
      if(!previous)return false;
      previous='';positions=[];
      return true;
    }
    const shown=messages.filter(node=>!node.hidden && (node.parentElement===document.body||node.parentElement.id==='game'));
    const key=shown.map(node=>node.id).join('/');
    const actors=faceExclusions(faces);
    if(!dirty&&key===previous&&!positions.some(b=>actors.some(a=>overlaps(a,b,1))))return false;
    if(dirty)fixed=controls.map(node=>{
      const {x,y,width:w,height:h}=node.getBoundingClientRect();return{x,y,w,h};
    }).filter(r=>r.w&&r.h);
    dirty=false;previous=key;
    const bounds={x:6,y:6,w:innerWidth-12,h:innerHeight-12};
    const boxes=shown.map(n=>{
      const w=n.offsetWidth,h=n.offsetHeight;
      const lower=n.id==='toast'||innerWidth<=645&&innerHeight>500;
      const y=lower ? innerHeight-(innerWidth<=645?162:123) : h+(innerHeight<500?8:70);
      return {id:n.id,x:innerWidth/2,y,w,h};
    });
    positions=[];
    for(const [i,box] of boxes.entries()){
      const blockers=fixed.concat(positions);
      const slot=placeOrders([box],bounds,blockers.concat(actors)).get(box.id)
        ||placeOrders([box],bounds,blockers).get(box.id);
      const node=shown[i];
      if(!slot){node.removeAttribute('data-placed');continue;}
      positions.push(slot);
      node.style.setProperty('--nx',Math.round(slot.x)+'px');
      node.style.setProperty('--ny',Math.round(slot.y)+'px');
      node.dataset.placed='';
    }
    return true;
  };
}
