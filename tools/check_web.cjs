/* Run with node tools/check_web.cjs. Requires only the Node standard library. */
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const web = path.resolve(__dirname, "../chonoi/web");
const html = fs.readFileSync(path.join(web, "index.html"), "utf8");
const blocks = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
assert.equal(blocks.length, (html.match(/<script\b/g) || []).length, "Every script must close");
for (const block of blocks) {
  if (block[1].trim()) new vm.Script(block[1]);
}

const classicFiles = ["feedback.js", "meal-planner.js", "ui-layout.js", "acoustic-audio.js"];
for (const name of classicFiles) {
  new vm.Script(fs.readFileSync(path.join(web, name), "utf8"), { filename: name });
}

// Kiểm tra cú pháp ES Modules cho toàn bộ client 3D (bỏ qua vendor)
const moduleFiles = [
  path.join(web, "app.js"),
  path.join(web, "hud.js"),
  path.join(web, "title-art.js"),
  ...fs.readdirSync(path.join(web, "render3d"))
    .filter((f) => f.endsWith(".js"))
    .map((f) => path.join(web, "render3d", f)),
];
for (const file of moduleFiles) {
  execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
}

JSON.parse(fs.readFileSync(path.join(web, "presentation.json"), "utf8"));
JSON.parse(fs.readFileSync(path.join(web, "assets3d", "manifest.json"), "utf8"));

const sandbox = { window: {} };
vm.createContext(sandbox);
for (const name of ["feedback.js", "meal-planner.js", "ui-layout.js"]) {
  vm.runInContext(fs.readFileSync(path.join(web, name), "utf8"), sandbox);
}

const cursor = sandbox.window.createEventCursor();
const event = { day: 1, tick: 42, name: "paid", data: { table_id: "T1" } };
assert.equal(cursor.take([event]).length, 0, "Opening a page primes silently");
assert.equal(cursor.take([event, event]).length, 1, "An identical occurrence in the same tick is new");
assert.equal(cursor.take([event, event]).length, 0, "Overlapping tail must not replay");
cursor.reset();
assert.equal(cursor.take([event]).length, 0, "Resume primes silently");

for (const hz of [30, 60, 120]) {
  const particles = [{ x: 0, y: 0, vx: 1, vy: 2, life: 120, maxLife: 120, type: "sparkle" }];
  for (let i = 0; i < hz; i++) sandbox.window.advanceFeedback(particles, [], { intensity: 0 }, 1 / hz);
  assert.ok(Math.abs(particles[0].x - 60) < 0.001);
  assert.ok(Math.abs(particles[0].y - 120) < 0.001);
}

const menu = { a: { recipe: { flower: 1 } }, b: { recipe: { flower: 1 } }, free: { recipe: {} } };
const stock = { flower: 1 };
for (const order of [["a", "b"], ["b", "a"]]) {
  const result = sandbox.window.planMeals(menu, stock, order);
  assert.equal(result.total, 1);
  assert.equal(result.portions[order[0]], 1);
  assert.equal(stock.flower, 1, "Planning never consumes inventory");
}
assert.equal(sandbox.window.planMeals(menu, {}, ["a", "free"]).total, 0);

const bounds = sandbox.window.GameLayout.scene(1024, 576);
const occupied = [];
const first = sandbox.window.GameLayout.bubble(300, 100, 200, bounds, occupied);
const second = sandbox.window.GameLayout.bubble(300, 100, 200, bounds, occupied);
assert.ok(first);
assert.ok(second, "Crowded labels try a second row");
const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
assert.ok(apart(first, second));
const face = { x: 167, y: 108, w: 38, h: 30 };
const narrow = { x: 10, y: 60, w: 300, h: 110 };
const order = sandbox.window.GameLayout.bubble(185, 121, 122, narrow, [face], { height: 38 });
assert.ok(order && apart(face, order), "An order label keeps a nearby face clear");
const corner = sandbox.window.GameLayout.bubble(312, 187, 160, narrow, [], { height: 44 });
assert.ok(corner.x + corner.w <= narrow.x + narrow.w && corner.y + corner.h <= narrow.y + narrow.h);
assert.equal(sandbox.window.GameLayout.bubble(185, 121, 122, narrow, [narrow]), null);

console.log("PASS 3D web syntax, ES modules, event occurrences, frame rates, shared ingredients and label bounds");
