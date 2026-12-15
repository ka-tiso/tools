# Tools — web app design

This branch holds the web app that brings every tool together: **Video → AI**, **Convert** and **QR codes**, plus a **Display** (theme) page. This README explains *why* it looks and behaves the way it does. Setup and deployment are in the README on `main`.

## 1. The idea: a game console home screen

The tools are laid out like games on a console's home screen, not like a dashboard.

- **A row of tiles you flip through.** One tile is always selected: it's bigger, glows, and fills the large "hero" area below with its name, a one-line pitch, chips showing what it accepts, and a big **▶ Start** button.
- **Auto-play, like a console's idle screen.** While nobody touches it, the row flips back and forth through the tools (Video → Convert → QR → Convert → …), 4 seconds on each. It skips Display and "More soon", which aren't tools.
  - Any key, click, touch, scroll, controller press, or hovering the tiles stops it at once. It starts again after 10 seconds of quiet.
  - It pauses while the tab is hidden, and it never changes the tile the menu remembers for you.
  - It works the way a console works: you look at one thing at a time, not a grid of equal choices.
- **A "More soon" tile** at the end is shown but turned off. It marks where future tools will go.
- **It remembers your last tile** (`localStorage`), so the menu reopens where you left it, like a console.
- **A hints bar** at the bottom lists the controls (← → choose, Enter start, T theme, Esc back), the way console menus show button hints.
- **Controller support.** The Gamepad API is read in a loop: the D-pad or stick moves, A starts, B goes back, Start opens Display. A "Controller connected" toast confirms it.
- **Optional sounds.** Short WebAudio beeps for move, select and done. They're off by default; the speaker button in the top bar turns them on.

**Rejected:** a DVD-logo bounce loading screen. After the mockups, the loading screen was redone as a **console launch screen**:
- a large tile with the tool's icon
- a progress bar that switches to a sliding bar when the length of the job isn't known
- a rotating tip
- a Cancel button (Esc also cancels)

## 2. Colour and type

| Choice | Why |
|---|---|
| **Near-black green background `#030603` with neon green `#39FF14`** | The brief was "black and neon green". The background has a slight green tint, so the neon looks like it's glowing rather than sitting on flat grey. |
| **Glow used only on selected things** | Neon everywhere is tiring and hides what matters. Only the chosen tile, the main button and focused items glow. |
| **Silkscreen (pixel font) for titles, buttons and menus** | Gives the console and arcade feel. It's used only for short labels, because it's hard to read in long text. |
| **Inter for body text** | Easy to read at small sizes on phones. |
| **JetBrains Mono for data** | File sizes, timestamps, hex colours, chips: anything you might compare character by character. |
| **Fonts bundled with the app (`@fontsource`)** | No calls to Google Fonts. The app works offline once loaded, and nothing about visitors is shared with a third party. |

Every colour is a CSS variable (`--bg`, `--surf`, `--fg`, `--accent`, `--glow` and so on), set by `html[data-theme]`. That's what makes whole-app theming possible (next section).

## 3. Themes (the Display page)

**Where to find it:** the sun button at the top right, or press **T** anywhere.

**How the page looks:** it copies a retro pixel menu. It's a list in the pixel font with a **chevron arrow** pointing at the current row. Next to the list is a **small preview window**, a miniature of the app drawn in the theme you're pointing at.
- Hover or move with the arrow keys to preview a theme.
- Click or press Enter to apply it.
- "● in use" marks the active one.

**The 8 themes** follow the Claude Code CLI's names. The two blue-and-orange themes are called **Dark-daltonized** and **Light-daltonized**. Anyone who saved the old names is moved over automatically.

| Theme | What it's for |
|---|---|
| System | Follows the device's light or dark setting, and changes live when the device switches. |
| Dark mode | The main neon-green-on-black look. |
| Light mode | Warm off-white `#F5F4EE` with a darker green `#11821F`, so text and buttons stay readable on a light background. |
| Dark-daltonized / Light-daltonized | Blue accents (`#4DA3FF` / `#0B5CC4`) instead of green, so "OK" and "bad" never depend on telling red from green. |
| Dark mode (ANSI colors only) / Light mode (ANSI colors only) | Only the 16 classic terminal colours, square corners, no glow, and a monospace font throughout. It looks like a terminal app. |
| Monochrome | Black, white and greys only. Images, videos and previews are shown in greyscale too. |

**Small details:**
- The saved theme is applied by a tiny inline script *before* the page draws, so it never flashes the wrong theme.
- The browser's top bar colour (`<meta name="theme-color">`) changes with the theme on phones.

## 4. Fits every screen

- **The whole interface scales with the window.** Every size is in `rem`, and on desktop the base size follows the window: it's designed at 1400 × 820 and grows up to 1.8× on big monitors, so a 1080p or 4K screen shows the same layout, just bigger. Short laptop screens shrink it slightly (down to 87.5%) so nothing falls off the bottom.
- **The home screen always fits.** The big icon has its own column and is sized to the space that's left, so it can't spill under the hints bar.
- **Phones, portrait:** one column, full-width Start button, navigation in a bar along the bottom.
- **Phones, landscape:** navigation moves to a rail on the left edge, and the home screen becomes two columns (what the tool is on the left; Start and Files/Photos/Camera on the right), so Start is never off-screen.
- **Checked on every change** at 9 sizes (1366 × 657 laptop, 1920, 2560, a small window, an iPad, two portrait phones, two landscape phones): no sideways scrolling, nothing sticking out, nothing clipped, Start always visible.

## 5. Getting around: Back, Forward, Home

As asked, navigation is always visible and easy to reach.

- **Desktop:** Back, Forward and Home are labelled pill buttons at the top left of the bar, at least 44 px tall.
- **Phones held sideways:** the same three buttons stack in a rail on the left edge, because a bottom bar would eat a third of a landscape screen.
- **Phones (760 px wide or less):** they move to a **fixed bar along the bottom**, with three equal 52 px buttons (Back, Home, Forward) where a thumb naturally rests. Page content gets extra bottom padding so the bar never covers anything.
- **Back and Forward grey out** when there's nowhere to go. The app keeps its own position in the browser history (`history.state.idx` plus a saved maximum), so the buttons are never on and doing nothing.
- **Hash routes** (`#/video`, `#/convert`, `#/qr`, `#/themes`): the browser's own back button, gestures and bookmarks all work. Vercel doesn't need any rewrite rules.
- **Esc** goes back, except while you're typing or while a job is running.

## 6. Files in, results out

- **Drop anywhere.** Drag a file from your file explorer onto any part of the window and a full-screen "Drop to open" overlay appears.
  - On a tool page, the file goes to that tool.
  - On the home screen, videos go to Video → AI and everything else goes to Convert.
- **Big dropzones** with a clear "Choose file" button, for people who don't drag.
- **On phones**, Files / Gallery / Camera buttons open the right picker directly, because phones don't do drag and drop.
- **A preview before every download:**
  - Video packs show the motion timeline and a grid of the chosen frames. You can tap a frame to remove it.
  - Conversions show the actual result: an image, a player for audio or video, rendered PDF pages, a sandboxed page for HTML, or the text itself.
  - QR codes show the finished code with its scan test results.
- **Share button.** On phones the main action becomes "Share to an AI app" (Web Share API), so a video pack can go straight into the Claude app.

## 7. The tools are connected

The tools pass files to each other, so you never download a file just to upload it again.

- **Recent files.** Every file you open or make, in any tool, goes on a shelf shown on the home screen and on each tool's start screen. Tap one to reopen it. It's kept in memory only and is gone when you close the tab.
- **"Send to" buttons** under every file and result offer only what makes sense for that file:
  - a video → **Video → AI** or **Convert**
  - an image → **QR logo**
  - a short text or link → **QR code**
  - any result → **Convert this result** again
- **Round trips.** If a browser can't play a video, Video → AI offers **Convert to MP4 and continue**. Convert does the conversion and hands the MP4 straight back.
- QR codes have a **More formats** button that sends the PNG to Convert (JPG, WebP, ICO, PDF).

## 8. Honest about limits

The app is designed never to fake a result.

- **Convert only lists formats the file can really become**, and rates each one *great*, *good* or *basic*, with a one-line note (for example "PDF: Text and headings only"). Formats that need the converter server say so instead of failing silently.
- **QR downloads stay locked** until the code passes every scan test:
  - 3 sizes
  - a blur, glare and noise test
  
  Colours that phones can't read are fixed automatically, and the app tells you what it changed.
- **Video → AI explains its choices.** The pack includes a prompt that tells the AI how the frames were picked and where the scene cuts are.

## 9. Privacy and speed

- **Everything runs in the browser.** Videos, images, PDFs and QR codes never leave the device. Only Office files (PowerPoint, Excel, old Word) go to the optional converter server, and the page says so.
- **Tools download in the background** once the home screen is up, so they open instantly later even if the connection gets worse. ffmpeg (32 MB) loads only the first time you convert audio or video.
- **A tool that fails to download is retried** three times. If it still fails, the page says "Couldn't load …" with Try again and Reload buttons, instead of silently staying on the previous screen.
- **Long jobs can be cancelled** and show real progress.

## 10. Accessibility

- A visible 3 px focus outline in the accent colour, and a "Skip to content" link.
- Every icon-only button has a text label for screen readers. The tile row is a proper tab list you can move through with arrow keys.
- Touch targets are 44–52 px.
- `prefers-reduced-motion` turns off every animation.
- The colorblind-friendly, ANSI and Monochrome themes (above) cover different kinds of vision and preference.

## Code map

```
index.html            loads the saved theme before first paint
src/main.js           top bar, Back/Forward/Home, router, drop overlay, keys, controller
src/themes.js         the 8 themes and the System listener
src/styles.css        theme variables and every component
src/ui.js             DOM helper, icons, loading screen, toasts, sounds, download/share, Send-to row
src/lib/shelf.js      recent files shared by every tool, and where each file can go next
src/tools/home.js     console tile row and hero
src/tools/themes-view.js  pixel menu with preview window
src/tools/video.js    Video → AI   (logic in src/lib/video-pack.js)
src/tools/convert.js  Convert      (logic in src/lib/convert-engines.js)
src/tools/qr.js       QR codes     (logic in src/lib/qr-render.js, src/lib/color.js)
server/               optional Office → PDF server (LibreOffice)
```
