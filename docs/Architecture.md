# Architecture

## Window and data

Electron starts one local renderer. Its sandboxed preload exposes named methods. Each IPC handler checks the sending frame and file URL. The renderer cannot navigate to another page or open windows. A restrictive CSP permits only packaged scripts and local or cine-scheme media. Built-in providers use separate sandboxed WebContentsView instances with persistent per-service partitions, no preload, no Node integration and no privileged bridge. The main process limits top-level navigation to an HTTPS domain list, blocks new windows and downloads, and only considers fullscreen and media key permissions. The gamepad loop maps controller input to a bounded list of Electron input events for the focused window. It does not inject scripts. A native View marks the pointer. The menu hides the service view and restores local focus. Closing the service destroys its web contents. Custom shortcuts and manual browser handoff remain external.

The main process persists a catalog in Electron userData. It contains selected paths, app registrations, server addresses and encrypted session tokens. The authentication password is sent during sign-in and never written by CineOS. Electron safeStorage encrypts tokens. This protects data at rest within the Windows account boundary. Renderer local storage contains settings, edits, search history and viewing progress. Removing a source leaves previously saved preferences and history on disk. Quit and remove CineOS profile data to reset completely.

## Media path

The scanner derives file IDs from paths and skips symbolic-link entries. Chokidar batches folder changes. Each refresh rebuilds the in-memory local index. On connection, the main process pages through Jellyfin Items. The renderer searches and ranks that in-memory catalog. Only a small window of each horizontal row is mounted. Very large imports can still consume memory or take time to scan.

The cine protocol maps local IDs to selected files and remote IDs to authenticated image requests or issued playback routes. Credentials stay in the main process. Requests forward range headers. A bounded in-memory image cache uses insertion order. Browser caches operate independently. Jellyfin playback reports use 10 million ticks per second. Browser playback state is saved locally every few seconds. Local progress can take precedence over newer server changes. No conflict resolution or offline report queue is included.

## Input and assets

The input loop reads standard button and axis values via requestAnimationFrame. Device and button indexes track held inputs independently. Only the active dialog participates in geometry-based focus movement. The previous focus ID is stored on the modal stack. The player remains mounted behind Quick settings. The compositor performs backdrop blur and transitions. Navigation cues use short synthesized Web Audio tones.

The icon source lives in build/CineOS.svg. Run npm run branding to regenerate the ICO and service marks. scripts/orbit.cpp renders four deterministic ringed planets as PPM images using procedural noise. The short WebM uses a slow push into the first landscape. The media and installer art are included so builds need no graphics toolchain.

## TV virtual devices

GoogleTV.tsx requests fixed actions over the local preload bridge. desktop/tv.cjs discovers TV device configurations, starts the user's SDK emulator and addresses local emulator serials by AVD name. Android commands use argument arrays and a fixed key map. The package list comes from the Android TV launcher category. SDK selection grants trust to the executables in that directory. Only select your own Android SDK.

desktop/tv-window.cjs checks the visible emulator window's port and process path, then registers a Windows DWM thumbnail via Koffi. The emulator keeps its own audio and lifecycle. Returning to CineOS releases the thumbnail. Web services use a separate idle timer in desktop/service.cjs that resizes the native web view when the header hides.
