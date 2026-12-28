(function () {
  "use strict";
  window.planMeals = function (menu, available, order) {
    const remaining = { ...available }, portions = {};
    const ids = [...new Set(order)].filter(id => menu[id]);
    ids.forEach(id => { portions[id] = 0; });
    let allocated;
    do {
      allocated = false;
      for (const id of ids) {
        const recipe = Object.entries(menu[id].recipe || {});
        if (!recipe.length || !recipe.every(([kind, count]) => count > 0 && (remaining[kind] || 0) >= count)) continue;
        recipe.forEach(([kind, count]) => { remaining[kind] -= count; });
        portions[id]++;
        allocated = true;
      }
    } while (allocated);
    return { portions, remaining, total: Object.values(portions).reduce((sum, n) => sum + n, 0) };
  };
}());
