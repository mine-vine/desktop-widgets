'use strict';
/* Векторные иконки редактора (24×24, линия 1.75, currentColor) и цветные плитки виджетов. */
(() => {
  const svg = (body, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  const types = {
    batteries: ['#30d158', '<rect x="2.5" y="7" width="16" height="10" rx="2.5"/><path d="M21.5 10.5v3"/><rect x="5.5" y="10" width="7" height="4" rx="1" fill="currentColor" stroke="none"/>'],
    clock: ['#5e5ce6', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>'],
    weather: ['#0a84ff', '<path d="M7 19a4.5 4.5 0 0 1-.6-8.96 6 6 0 0 1 11.3-.94A4.5 4.5 0 0 1 17 19Z"/>'],
    media: ['#ff375f', '<path d="M9 18V5.5l11-2V16"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'],
    calendar: ['#ff453a', '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
    events: ['#5e5ce6', '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M7.5 14h5M7.5 17.5h8"/>'],
    reminders: ['#ff9f0a', '<circle cx="12" cy="12" r="9"/><path d="m8 12.4 2.7 2.7L16 9.6"/>'],
    photos: ['#bf5af2', '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'],
    system: ['#32ade6', '<path d="M3 12h4l3-8 4 16 3-8h4"/>'],
    pomodoro: ['#ff6b3d', '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5"/>'],
    launcher: ['#7d7aff', '<path d="M13 2.5 4.5 14H11l-1 7.5L18.5 10H12Z"/>'],
    note: ['#e0b400', '<path d="M4.5 4h15v10.5L14.5 20h-10Z"/><path d="M14.5 20v-5.5h5M8 9h8M8 12.5h4"/>'],
    countdown: ['#a2845e', '<path d="M6.5 2.5h11M6.5 21.5h11M7.5 2.5v3a4.5 4.5 0 0 0 2 3.7L12 11l2.5-1.8a4.5 4.5 0 0 0 2-3.7v-3M7.5 21.5v-3a4.5 4.5 0 0 1 2-3.7L12 13l2.5 1.8a4.5 4.5 0 0 1 2 3.7v3"/>'],
    currency: ['#00b8a9', '<path d="M8.5 21V3.5h5.5a4.25 4.25 0 0 1 0 8.5H6.5M6.5 16h9"/>'],
    network: ['#3478f6', '<path d="M2.5 8.8a15 15 0 0 1 19 0M5.5 12.3a10 10 0 0 1 13 0M8.8 15.8a5 5 0 0 1 6.4 0"/><circle cx="12" cy="19.3" r="1.2" fill="currentColor" stroke="none"/>'],
    worldclock: ['#1fb59a', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z"/>'],
    visualizer: ['#ff2d92', '<path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/>'],
  };

  const ui = {
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    sparkles: '<path d="M11 3.5 12.9 8.6 18 10.5l-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9Z"/><path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15V5.5A2.5 2.5 0 0 1 7.5 3H15"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.5A2 2 0 0 0 9 21.5h6a2 2 0 0 0 2-2L18 7M9 7V4h6v3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pointer: '<path d="M5 3.5 19 10l-6.2 1.8L10.5 18Z"/><path d="m13 12 5 5"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  };

  window.EI = {
    icon: (name, cls) => svg(ui[name] || '', cls),
    color: (type) => (types[type] || ['#71717a'])[0],
    // цветная плитка виджета (как иконки настроек в системах Apple/Microsoft)
    tile: (type, size = 34) => {
      const [c, body] = types[type] || ['#71717a', ui.grid];
      return `<span class="tile" style="--c:${c};--s:${size}px">${svg(body)}</span>`;
    },
  };
})();
