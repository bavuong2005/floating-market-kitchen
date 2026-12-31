// Chapter marks for the day ledger. Silhouettes share the roof, boat and
// market pole proportions from the playable river. No external images.
const sun = '<circle cx="89" cy="45" r="24" fill="#ffcf68"/>';
const moon = '<path d="M79 10a22 22 0 1 0 27 29A20 20 0 0 1 79 10" fill="#f7de92"/>';
const water = '<path d="M8 58H261M36 64h31m12 0h57m20 0h49m-107 6h25m9 0h43" stroke="#7eb4a2" stroke-width="2" stroke-linecap="round"/>';
const ridge = '<path d="M5 57q28-7 35-17l8 3 18-6 28 13 19-7 12-6 15 3 14-6 19 9 35 1 23 10 35 3" fill="#357974"/>';
const birds = '<path d="M27 26q6-2 11 3 1-5 8-7m3-6q5-1 8 3 2-5 7-5m48 12q5-1 9 2 1-4 7-5" fill="none" stroke="#f9eabe" stroke-linecap="round" stroke-width="1.8"/>';
const sampan = '<g transform="translate(96,0)"><path d="M0 46q46 11 110-2l-10 11Q55 60 10 55Z" fill="#0b3539" stroke="#eab052" stroke-width="2"/><path d="M19 49v-9h32v10m0-10-5-8H22l-5 8Z" fill="#d57439"/><path d="M17 40h35l-5-9H23Z" fill="#ffce70"/><path d="M72 48l3-35h22" fill="none" stroke="#ffe1a1" stroke-width="2.2"/><path d="M82 14v19m9-19v14m-31 19 8-10 7 10" stroke="#ffdf87"/><g fill="#f7954a"><ellipse cx="82" cy="25" rx="4" ry="6"/><circle cx="91" cy="22" r="4"/></g><path d="M51 49l8-8 4 9" fill="#ffcc62"/></g>';
const house = '<g transform="translate(120,1)"><path d="M15 29h96v22H15Z" fill="#bb5b2f"/><path d="M5 30 22 13h84l16 17Z" fill="#082f33" stroke="#8ab49a" stroke-width="2"/><path d="M31 36h13v13H31Zm19 0h13v13H50Zm39-4v8m0-4a4 4 0 1 0 .01 0" fill="#ffcd59" stroke="#ffcc62" stroke-width="2"/><path d="M0 50h119m-104 0v6m33-6v6m37-6v6m24-6v6" stroke="#0b3539" stroke-width="4"/></g>';
export function chapterMark(chapter,host) {
  const night=chapter==='shop'||chapter==='end';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 270 76');svg.setAttribute('aria-hidden','true');
  svg.setAttribute('class','chapter-mark');
  // Only local path constants are used here.
  svg.innerHTML=(night?moon:sun+birds)+ridge+water+(night?house:sampan);
  host.append(svg);
}
