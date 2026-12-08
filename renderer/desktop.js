'use strict';
// Рабочий стол: рисует виджеты из конфига и сообщает форму окна (только под виджетами).
(async () => {
  const engine = new W.Engine(document.getElementById('root'));
  let cfg = await window.api.getConfig();
  if (!cfg || cfg.version !== 2) { cfg = W.defaultConfig(); window.api.setConfig(cfg); }

  const pushRegion = () => window.api.setRegion(engine.rects());
  engine.onRender = pushRegion;
  // виджет сам поменял свои настройки (текст заметки, выбранные фото…)
  engine.onOptions = (id, patch) => {
    cfg = { ...cfg, widgets: cfg.widgets.map((w) => (w.id === id ? { ...w, options: { ...w.options, ...patch } } : w)) };
    engine.render(cfg);
    window.api.setConfig(cfg);
  };
  window.api.on('config', (c) => { cfg = c; engine.render(cfg); });
  window.api.on('wallpaper', (w) => engine.setWallpaper(w));
  engine.setWallpaper(await window.api.getWallpaper());
  window.__desk = { engine, get cfg() { return cfg; } }; // для съёмки демо
  engine.render(cfg);
})();
