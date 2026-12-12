# Demo video script: recording with ScreenToGif

The script of the two-minute video that the README links (task 12.5), in the version for ScreenToGif. The owner records the video in five clips. ScreenToGif records each clip and shows the keys in it, so OBS and Carnac are not needed. The agent cuts and joins the clips, burns in the captions and makes the thumbnail. The video has no sound, so the captions tell the story. It goes to YouTube as an unlisted video, with the captions also as a subtitle track.

## Plan of the video

| Time      | Clip | Scene                                                          |
| --------- | ---- | -------------------------------------------------------------- |
| 0:00–1:00 | A    | The problem, then keyboard triage                              |
| 1:00–1:10 | B    | The tablet slide-over                                          |
| 1:10–1:20 | C    | The phone flow                                                 |
| 1:20–1:40 | D    | Mod log search, queue health charts                            |
| 1:40–2:00 | E    | Quality: tests, Lighthouse, axe, the architecture, the AI work |

The video can be 2:15 at most. Take your time in each clip: the agent can cut pauses, but cannot add time that a clip does not have. Keep still for 2 s at the start and at the end of each clip.

## Set up once

1. ScreenToGif is installed already: the winget package `NickeManarin.ScreenToGif`. Do not use the Microsoft Store app "ScreenToGif - Record your screen", which is from another publisher.
2. ScreenToGif saves a video through FFmpeg. Install FFmpeg (Git Bash):

   ```sh
   winget install --id Gyan.FFmpeg --exact
   ```

   The install puts `ffmpeg.exe` into `%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-<version>-full_build\bin\` and adds this folder to the user PATH. A terminal that was open before the install does not see the new PATH, and neither does a new tab of an app that was open (for example, WebStorm): `where.exe ffmpeg` then finds nothing. In ScreenToGif, Options → Extras, set the full path of `ffmpeg.exe` as the FFmpeg location.

3. In ScreenToGif, Options → Keyboard: choose a global key for start and pause and one for stop. Take keys that Chrome does not use (for example, Chrome asks about caret browsing on `F7`).
4. Open a Chrome profile for the video, with English pages and no offer to translate them (Git Bash):

   ```sh
   '/c/Program Files/Google/Chrome/Application/chrome.exe' --user-data-dir="$TEMP/mq-demo" --lang=en-US --no-first-run --no-default-browser-check http://localhost:3000/queue
   ```

   In this Chrome window, open `chrome://settings/appearance` (the settings of Chrome, not of Windows). Set Mode to Light, so GitHub (clip E) is light like the app. On the same page, leave "Switch between two most recently used tabs with Ctrl+Tab" off, as it is in a new profile: clip E needs `Ctrl + Tab` to go to the next tab.

5. Push the branch `day-12-docs`: clip E shows the README on GitHub, and the AI section of task 12.4 is not on GitHub yet.

## Before you record

1. Windows: turn on Do not disturb. Switch the keyboard layout to ENG (US) with `Win + Space`, so the key overlay shows Latin letters.
2. Start the app once, in its own Git Bash terminal at the repo root. Run `pnpm build` first only if the code changed since the last build.

   ```sh
   pnpm db:up
   pnpm start
   ```

3. Before the trial clip and before each take of clip A, load fresh data in a second terminal, then press `F5` in Chrome. The seed deletes the local data and loads the `full` preset, the data of the live demo, with the reports always in the same order.

   ```sh
   pnpm db:seed
   ```

4. Record the clips in the order A, B, C, D, E. Clips B to D use the data that clip A left; a retake of B, C or D needs no new seed.
5. Before each clip: press `F11` for full screen and wait until the hint "Press F11 to exit full screen" is gone. Open the ScreenToGif recorder on the whole screen, at the FPS of the trial clip. Click into the page, start with the global key and keep still for 2 s.
6. At the end of each clip: keep still for 2 s and stop with the global key. The agent cuts the 2 s at both ends, and with them the start and stop keys.
7. ScreenToGif keeps every frame in its cache until you discard the project. Check the free disk space before clip A, the longest clip (about 60 s).

## Trial clip (10 s, once)

1. Press `F11` in Chrome. Open the ScreenToGif recorder, choose the whole screen and 20 FPS.
2. Click report 1 in the queue. Start with the global key, and keep still for 2 s.
3. Press `j`, `j`, `k`, `j`, `a`, `z`, about 1 s apart. Turn the mouse wheel down and up for 2 s. Keep still for 2 s, then stop with the global key. The editor opens.
4. In the editor, open Image → Key strokes. Put the keys in the bottom-left corner, inside the side bar of the app (the left 280 px of the screen, below "Removal reasons"), with large letters. Apply.
5. Save the clip with File → Save as: a video, MP4, through FFmpeg. Also save the project (`.stg`), so you can apply the keys again.
6. Play the MP4. Check three things:
   - The moves and the scroll are smooth enough.
   - Every key shows.
   - The keys cover no report.
7. If the video jerks, try 30 FPS. If it still jerks, tell the agent: the other way is OBS and Carnac. You can also send the agent the path of the MP4: the agent checks its frame rate with FFmpeg.

The trial changes the data: run `pnpm db:seed` before clip A.

## After each clip

1. In the editor, apply Image → Key strokes as in the trial.
2. Save the clip as MP4 (`clip-a.mp4` to `clip-e.mp4`) and as a project. Do not cut the clip: the agent cuts the pauses.

## Clip A: the problem and keyboard triage (0:00–1:00)

After a fresh seed the queue starts with these reports:

1. "The best tyre pressure deals you will see this week" (Spam)
2. "Anyone watching the match tonight?" by Corine.Kuvalis76 (Off-topic)
3. "My new video series is all about knife skills" by Sallie.Howell94 (Self-promotion)
4. "Anyone watching the match tonight?" by Caitlyn55 (Off-topic)
5. "Study proves weeknight pasta doubles your income" (Misleading)

| Step | Do                                                                       | The screen shows                                                                                                      | Caption                                                |
| ---- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| A1   | Nothing, for 4 s.                                                        | The queue with 10,500 reports; report 1 in the preview.                                                               | ModQueue: a moderation queue built for the keyboard    |
| A2   | Point at the list. Turn the wheel down for 3 s, then back up to the top. | The reports pass by.                                                                                                  | Over 10,000 reports wait. Clicking through is slow.    |
| A3   | Click report 1.                                                          | Its row has the focus ring.                                                                                           | Here, each decision is one key.                        |
| A4   | `j`, `j`, `k`, `j`, about 1 s apart.                                     | The focus goes to report 3, back to 2, then to 3 again. The preview follows.                                          | j and k move; the preview follows.                     |
| A5   | `a`                                                                      | Report 3 leaves the list, and report 4 is active. The toast "Approved".                                               | a approves, and the next report is ready at once.      |
| A6   | `z`                                                                      | Report 3 is back and active. The toast "Undone".                                                                      | z undoes the last action.                              |
| A7   | `k`                                                                      | Report 2 is active.                                                                                                   |                                                        |
| A8   | `r`, then `↓`. Wait 3 s.                                                 | The dialog "Remove 1 item" with Off-topic chosen. The message preview says "Hi Corine.Kuvalis76, … Photography Tips". | r removes with a reason; the message fills itself in.  |
| A9   | `Ctrl + Enter`                                                           | The dialog closes. The toast "Removed"; report 3 is active.                                                           |                                                        |
| A10  | `x`, `j`, `x`, `j`, `x`                                                  | Reports 3, 4 and 5 are selected. The bar says "3 selected".                                                           | x selects; then one key acts on every selected report. |
| A11  | `a`                                                                      | The toast "Approved 3 items".                                                                                         |                                                        |
| A12  | `?`. Wait 3 s.                                                           | The dialog "Keyboard shortcuts".                                                                                      | ? shows every shortcut. Single keys can be turned off. |
| A13  | `Esc`. Wait 2 s, then stop the recording.                                | The queue.                                                                                                            |                                                        |

## Clip B: tablet (1:00–1:10)

Before the clip: press `F11` to leave full screen. Press `F12` for DevTools, and in its menu (⋮) choose Dock side → Undock into separate window. Press `Ctrl + Shift + M` for the device toolbar and set Dimensions: Responsive, 960 × 720, 100 %. Click into the page and press `F11`.

| Step | Do                                 | The screen shows                                                                                                   | Caption                                   |
| ---- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| B1   | Click the first report.            | A slide-over panel opens on the right, over the list.                                                              | Tablet: the report opens in a slide-over. |
| B2   | `r`, `Space`, `Ctrl + Enter`       | The remove dialog over the panel, with Spam chosen. Then the toast "Removed", and the panel shows the next report. | The keys work there too.                  |
| B3   | Wait 2 s, then stop the recording. |                                                                                                                    |                                           |

Do not end the clip with `Esc`: while a toast is open, `Esc` closes the toast first, not the panel (B11 in the backlog).

## Clip C: phone (1:10–1:20)

Before the clip: in the device toolbar, choose Pixel 7 and the zoom Fit to window.

| Step | Do                                 | The screen shows                                                             | Caption                                                |
| ---- | ---------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------ |
| C1   | Click the first report.            | The report fills the screen, with Approve, Remove… and Ban… in a bottom bar. | Phone: the report fills the screen, with a bottom bar. |
| C2   | Click Approve.                     | The toast "Approved", and the next report.                                   |                                                        |
| C3   | Click × (Close) at the top right.  | The list.                                                                    |                                                        |
| C4   | Wait 2 s, then stop the recording. |                                                                              |                                                        |

## Clip D: mod log and queue health (1:20–1:40)

Before the clip: close DevTools, so the page leaves the device mode, and press `F11`.

| Step | Do                                                                                                 | The screen shows                                                                                  | Caption                                                      |
| ---- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| D1   | Click "Mod log" in the side bar.                                                                   | The newest actions first: the ones of clips A to C.                                               | The mod log: every action, with filters and search.          |
| D2   | Click Search and type `Sallie`.                                                                    | The actions on the posts of Sallie.Howell94, with "Approved" and "Approved · Undone" from clip A. |                                                              |
| D3   | Click "Queue health".                                                                              | Four numbers and three charts.                                                                    | Queue health: reports per hour, time to action, top reasons. |
| D4   | Point at the peak of "Reports per hour" for 2 s, then turn the wheel down to "Top report reasons". | A tooltip with the count, then the third chart.                                                   |                                                              |
| D5   | Wait 2 s, then stop the recording.                                                                 |                                                                                                   |                                                              |

## Clip E: quality, architecture and the AI work (1:40–2:00)

Before the clip: open these four tabs, in this order, and wait until each one has loaded (the diagram takes a moment). Go to the first tab and press `F11`.

1. `https://github.com/alxwdev/mod-queue/blob/day-12-docs/README.md#testing`
2. `https://github.com/alxwdev/mod-queue/blob/day-12-docs/README.md#quality`
3. `https://github.com/alxwdev/mod-queue/blob/day-12-docs/README.md#architecture`
4. `https://github.com/alxwdev/mod-queue/blob/day-12-docs/README.md#how-i-built-this-with-ai-agents`

| Step | Do                                               | The screen shows                                   | Caption                                                                                                      |
| ---- | ------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| E1   | Wait 5 s.                                        | The Testing section.                               | 1,226 Jest and 29 Playwright tests run in CI.                                                                |
| E2   | `Ctrl + Tab`. Wait 6 s.                          | The Quality table: Lighthouse, INP, axe, coverage. | Lighthouse on production: accessibility 1.00 on every screen. Then: axe checks every component and E2E test. |
| E3   | `Ctrl + Tab`. Wait 5 s.                          | The architecture diagram.                          | One Next.js app with a GraphQL API package, Prisma and Postgres.                                             |
| E4   | `Ctrl + Tab`. Wait 6 s, then stop the recording. | "How I built this with AI agents".                 | Built with Claude Code from a written plan, one task at a time. Then: Live demo: mod-queue.vercel.app        |

## After the recording

1. **Owner**: send the agent the paths of the five MP4 files. The keys are already in them.
2. **Agent**: cut the pauses and join the clips with FFmpeg; burn in the captions of this script, each where it covers nothing that the scene shows; write the same captions as an SRT file; make `docs/images/video-thumbnail.png` from a frame. The encode uses the NVENC encoder of the graphics card, so the processor stays free.
3. **Owner**: upload the MP4 to YouTube: Visibility Unlisted; "No, it's not made for kids"; Subtitles → English → Upload file → With timing → the SRT file. Send the agent the link.
4. **Agent**: link the video from the README, with the thumbnail.
