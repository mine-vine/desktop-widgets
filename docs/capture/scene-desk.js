// Сценарий для демо-видео рабочего стола (выполняется в окне виджетов через -Eval).
// Подробности погоды → системы → смена треков (акцент за обложкой) → перестановка и новый виджет.
(() => {
  const { engine } = window.__desk;
  const at = (s, fn) => setTimeout(fn, s * 1000);
  const move = (patch) => {
    const cfg = window.__desk.cfg;
    engine.render({ ...cfg, widgets: patch(cfg.widgets.map((w) => ({ ...w }))) });
  };
  at(0.6, () => engine.openDetails('weather-demo'));
  at(3.6, () => engine.closeDetails());
  at(4.6, () => engine.openDetails('system-demo'));
  at(7.6, () => engine.closeDetails());
  at(8.4, () => window.api.mediaCmd('next'));
  at(10.8, () => window.api.mediaCmd('next'));
  // поменять местами события и заметку
  at(13.2, () => move((ws) => { const e = ws.find((w) => w.type === 'events'), n = ws.find((w) => w.type === 'note'); [e.y, n.y] = [n.y, e.y]; return ws; }));
  // и добавить цифровые часы
  at(15.0, () => move((ws) => {
    const e = ws.find((w) => w.type === 'events'), n = ws.find((w) => w.type === 'note'); [e.y, n.y] = [n.y, e.y];
    return [...ws, { id: 'clock-new', type: 'clock', x: 10, y: 0, w: 2, h: 2, options: { ...W.types.clock.defaults, style: 'digital' }, style: {} }];
  }));
  return 1;
})();
