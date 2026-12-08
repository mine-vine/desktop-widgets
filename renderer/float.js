'use strict';
// Один виджет поверх всех окон (options.onTop). Окно создаёт main.js — по окну на виджет.
(async () => {
  const id = new URLSearchParams(location.search).get('id');
  const engine = new W.Engine(document.getElementById('root'));
  let cfg = await window.api.getConfig();

  // Поверх программ стекло с обоями смотрелось бы чужеродно — карточка просто плотнее, чтобы читалась на любом фоне
  const view = (c) => {
    const w = c?.widgets?.find((x) => x.id === id);
    if (!w) return null;
    const opacity = Math.max(Number(w.style?.opacity ?? c.theme.opacity ?? 0.5), 0.85);
    return {
      ...c,
      theme: { ...c.theme, glass: 'none', liveGlass: 'off' },
      widgets: [{ ...w, x: 0, y: 0, style: { ...w.style, glass: 'none', opacity } }],
    };
  };
  const show = () => { const v = view(cfg); if (v) engine.render(v); };

  engine.onRender = () => window.api.setRegion(engine.rects());
  engine.onOptions = (wid, patch) => {
    cfg = { ...cfg, widgets: cfg.widgets.map((w) => (w.id === wid ? { ...w, options: { ...w.options, ...patch } } : w)) };
    show();
    window.api.setConfig(cfg);
  };
  window.api.on('config', (c) => { cfg = c; show(); });
  show();

  // тянем окно за карточку (не за кнопки и поля); двигает main.js — так окно не отстаёт от курсора
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !e.target.closest('.card') || e.target.closest('button, a, input, textarea, select, label, [contenteditable]')) return;
    e.preventDefault();
    document.body.classList.add('dragging');
    window.api.floatDrag(true);
    const up = () => { document.body.classList.remove('dragging'); window.api.floatDrag(false); window.removeEventListener('mouseup', up); window.removeEventListener('blur', up); };
    window.addEventListener('mouseup', up);
    window.addEventListener('blur', up);
  });
})();
