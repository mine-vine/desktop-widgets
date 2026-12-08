<div align="center">

<img src="build/icon.png" width="96" alt="" />

# Desktop Widgets

**Beautiful widgets right on your Windows desktop**: clock, weather, music, calendar, events, notes and 11 more.
Frosted and liquid glass, one-click themes, and live Wallpaper Engine wallpapers showing through the glass.

[![Download for Windows](https://img.shields.io/badge/Download_for_Windows-v1.4.0-6e7bff?style=for-the-badge&logo=windows11&logoColor=white)](https://github.com/mine-vine/desktop-widgets/releases/latest)

![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-0a84ff?logo=windows11&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-45-47848f?logo=electron&logoColor=white)
![Languages](https://img.shields.io/badge/UI-English%20%7C%20Русский-555)

**English** · [Русский](README.ru.md)

<img src="docs/images/en/desktop.png" alt="Widgets on the desktop" />

</div>

## Install

1. Open the [latest release](https://github.com/mine-vine/desktop-widgets/releases/latest) and download **`DesktopWidgets-Setup-<version>.exe`**.
2. Run it. One-click install, **no admin rights needed**. A few seconds later the widgets are on your desktop
   and the settings window opens next to them.
3. A **Desktop Widgets** shortcut appears on the desktop and in the Start menu.

| | |
|---|---|
| **Open settings** | the Desktop Widgets shortcut or the tray icon. If the widgets are already running, the shortcut just shows the settings window |
| **Start with Windows** | tray icon → "Start with Windows". At sign-in only the widgets appear, without the settings window |
| **Show / hide** | <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>W</kbd> |
| **Language** | English or Russian, following Windows by default. Change it in Appearance → Language or in the tray menu |
| **Update** | download and run the new installer over the old one. Your layout and settings are kept |
| **Uninstall** | Settings → Apps → Desktop Widgets. Settings stay in `%APPDATA%\desktop-widgets` |

## What it looks like

<a href="docs/media/demo-en.mp4"><img src="docs/images/en/demo.gif" alt="Click a widget for details; the accent follows the album art; widgets glide into place" width="800" /></a>

<sub>▶ [Watch the video (mp4, 18 s)](docs/media/demo-en.mp4)</sub>

### Click a widget for details

**Weather** opens an hourly forecast with sunrise, sunset, humidity, wind and a 7-day forecast with rain chances.
**System** opens live CPU, memory and network charts. **Calendar** opens the month with the events of the day you clicked. Close the panel with ✕, <kbd>Esc</kbd>, or by clicking anywhere else.

### The album art colors your widgets

Turn on **Appearance → Accent from album art**. While music plays, every widget's accent smoothly shifts
to the main color of the current track's cover, in any player Windows knows about (Spotify, Yandex Music, a browser…).

### Events: your own and from your calendars

The **Events** widget shows what's coming up, with "in 25 min" countdowns and desktop notifications.
- Add your own events in the widget settings: a birthday, a gym session, a deadline. They can repeat weekly, monthly or yearly.
- Or connect **Google Calendar, Outlook, iCloud or Yandex Calendar** with their private iCal (ICS) link. Recurring meetings,
  time zones and cancellations are handled. Calendars refresh every 15 minutes, and the last copy is kept for when you're offline.
- The **Calendar** widget shows the same events: colored dots on busy days, a "Coming up" list in the 4×2 size,
  and a click opens the month with the day's events. Add an event right there: pick a day, type a title and an optional time.

<details>
<summary>Where do I find the ICS link?</summary>

- **Google:** Calendar settings → your calendar → "Integrate calendar" → "Secret address in iCal format".
- **Outlook:** Settings → Calendar → Shared calendars → "Publish a calendar" → ICS link.
- **iCloud:** Calendar → Share → "Public calendar" → copy the link.
- **Yandex:** Calendar settings → "Export" → iCal link.

The link is stored only on your computer.
</details>

### Smooth by default

Widgets glide to their new place when you change the layout and fade in when you add them. The glass blur follows along.
Windows' "reduce animations" setting is respected.

### One-click themes

Dark, frosted and liquid glass, light, neon, minimal, terminal. Or pick your own colors, transparency,
corner radius, font and size. "Match colors to wallpaper" takes the shades from your wallpaper.

<img src="docs/images/en/themes.gif" alt="Switching built-in themes" width="772" />

### Settings window

Find a widget, click it, and it takes the next free spot. Drag widgets around the grid, and change the size and style of each one.
<kbd>Del</kbd> deletes, <kbd>Ctrl</kbd> + <kbd>Z</kbd> undoes.

<img src="docs/images/en/editor.png" alt="Settings window with the Events widget selected" />

## Widgets

| | Widget | What it shows |
|---|---|---|
| 🕒 | **Clock** | analog or digital, smooth or ticking second hand |
| 🌍 | **World clock** | time in several cities, with day and night |
| 📅 | **Calendar** | month view with colored dots for your events; 4×2 adds a "Coming up" list; click for the day's events and quick add |
| 🗓️ | **Events** | upcoming events: your own plus Google / Outlook / iCloud / Yandex calendars, with notifications |
| ⏳ | **Countdown** | days and hours left until an event |
| 🍅 | **Pomodoro** | focus and break timer with a sound; pin it to float on top of all windows |
| ✅ | **Reminders** | to-do list with timed notifications |
| 📝 | **Note** | sticky note you edit right on the desktop |
| 🚀 | **Launcher** | shortcuts to apps, folders and sites with their real icons |
| 🎵 | **Now playing** | track, cover and controls for any Windows player (Spotify, Yandex Music, browser…) |
| 🎚️ | **Visualizer** | 8 styles: bars, peaks, mirror, equalizer, spectrum, wave, scope, circle; 6 palettes and glow |
| 🖼️ | **Photos** | slideshow of your photos |
| ⛅ | **Weather** | now and forecast for any city (Open-Meteo); click for hourly and 7-day forecast |
| 💱 | **Exchange rates** | official Bank of Russia rates (RUB) with daily change |
| 📊 | **System** | CPU, memory, disk, uptime; click for live charts |
| 📶 | **Network** | download and upload speed, ping, Wi-Fi |
| 🔋 | **Batteries** | laptop and Bluetooth devices (headphones, mouse, gamepad) |

## Glass and Wallpaper Engine

- **Frosted glass**: your wallpaper, blurred under each widget.
- **Liquid glass**: glass with refraction at the edges.
- **Live glass**: with Wallpaper Engine (or any other animated wallpaper), the animation itself shows through the glass.
  Only the desktop is captured, never app windows. "Auto" turns it on when Wallpaper Engine is running;
  the switch is in Appearance → Live glass.

## For developers

Requires Windows 10/11 and Node.js 20+.

```powershell
npm install
npm start          # run from source
npm run dist       # installer → dist\DesktopWidgets-Setup-<version>.exe
```

- NSIS can't handle paths longer than 260 characters, so build from a short path such as `C:\dev\desktop-widgets`.
- The app icon is drawn by `build/make-icon.js`.
- Screenshots, GIFs and the demo video are captured in a demo mode with no personal data. See [docs/capture.md](docs/capture.md).
- UI text lives next to the code as `L('Русский', 'English')` pairs; the language comes from `config.lang` (`auto` / `ru` / `en`).

<details>
<summary>How it works</summary>

- `main.js`: main process. Desktop widget window, settings window, tray, system data, calendar downloads.
- `desktop.js`: embeds the window into the Windows desktop via WinAPI (koffi).
- `wallpaper.js`: finds the current wallpaper, including Wallpaper Engine.
- `helpers/*.ps1`: music (Windows Media Session), network, Bluetooth batteries, shortcut icons.
- `renderer/shared`: the engine and all widgets; `renderer/editor.*`: the settings window.
- Settings are a single file, `%APPDATA%\desktop-widgets\config.json`.

</details>
