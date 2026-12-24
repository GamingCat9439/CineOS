# CineOS 0.3.0 preview verification

## Passed in this build environment
 
- Tested service opening, closing, focus restoration, menu and blocked-authentication handoff with simulated IPC. Tested Jellyfin setup and library selection with fixture data. View doubles verified navigation boundaries, pointer clicks, keyboard dispatch, HTML fullscreen geometry and cleanup. Verified all eleven images decode, simulated controller selection and dispatch of the Crunchyroll HTTPS URL, and both default and customized 0.1.0 favorites migrations. No third-party playback or account was exercised.
- In 0.2.1, compared public YouTube TV requests with desktop and generic Smart TV user agents. The desktop HTML contained a redirect to regular YouTube. The Smart TV response identified its client as TVHTML5. A separate clean Chromium test using the same profile reached the Dutch YouTube TV sign-in interface, and Enter opened the options screen. This did not test a Windows Electron session, account pairing or video playback.
- Simulated service navigation verified profile selection, desktop reset, YouTube Back and View actions, and the menu switch. The service menu screenshot uses a test bridge.

- Installed dependencies, strict TypeScript compilation, ESLint, Vite production bundling and eleven Node tests.
- Exercised real temporary folders, filename identification, sidecars, duplicate detection and missing directories.
- Tested the production bundle in headless Chromium with a simulated desktop bridge. Checked setup, gamepad button simulation, keyboard navigation, focus restoration, quick settings, virtual keyboard input, password masking, search submission, app launch dispatch, fullscreen dispatch and persistence across reloads. Tested a 3,000-movie fixture, virtual row movement both ways and an intentionally missing media file. Played, paused and sought the included WebM. Inspected screenshots at 1920 × 1080. Checked hero and shelf separation at 2560 × 1440 and 3840 × 2160.
- Exercised the main-process handlers with Electron doubles and fixture HTTP responses. Covered sender restrictions, login, item browsing, 401 and offline failures, playback options, stream forwarding, favorites, progress conversion and disconnect. Safe storage, Windows launching and fullscreen calls were simulated.
- In the preceding 0.1.0 build, ran the unchanged Node publishing helper with a temporary local bare Git repository, a stand-in credential helper and a restricted file-only Git transport. Verified initial publishing, a subsequent version commit and refusal after an independent remote change. No user GitHub repository was changed.
- Built x64 Windows packages on Linux. Used Electron Builder with a local Electron archive, resedit for PE resources and Builder's archive-based NSIS uninstaller extraction. The regular Windows build uses Builder's native tooling. Checked x64 architecture, version metadata, six icon sizes, portable archive integrity and byte equality of the packaged renderer and desktop sources.

- Checked idle bar timing at 9,999 and 10,000 ms and input handling with simulated time and views. Verified SDK discovery with temporary configuration files, simulated ADB device selection, launch, APK installation, input, mirroring lifecycle and shutdown. Tested thumbnail geometry separately. Checked the Google TV image catalog and TV profile in avdmanager. Inspected Apps and both Google TV renderer states using a simulated bridge.

## Open verification work

No Windows hypervisor or KVM was available. The TV installer script, virtual device boot, real APK installation, controller latency, Windows DWM mirroring, audio and provider playback still need live Windows testing.

The preview is unsigned. No Windows GUI, physical Xbox controller or authorized live Jellyfin instance was available. Windows installation, uninstallation, shortcuts, profile encryption, local protocol playback in Electron, native dialogs, Bluetooth, rumble, multiple devices, sustained performance, real server playback and progress, external services and GitHub authentication need device-level testing. The Linux environment blocked the virtual display, so the screenshots show the built renderer with a simulated bridge. The Windows CI workflow has not run here.

## Product boundaries

- Normal in-app browsing uses controller input. First-time folder, executable and image selection, theme file dialogs and Windows display or audio configuration use native dialogs. Another input device may be needed. The pointer operates only within the active built-in service. Controller focus behavior inside live websites and real Electron view composition still need Windows testing. Commercial playback depends on each service and its DRM requirements. The YouTube TV web profile changes the user agent. No DRM component is packaged.
- The player uses available Chromium codecs. Local alternate audio and bitmap or embedded subtitles require a compatible external player. Jellyfin audio switching uses progressive transcoding. Seeking, output format, track availability and subtitle conversion depend on the source and server. Some unsupported streams may not play. Playback errors offer another quality or Windows fallback as appropriate.
- The local index uses filenames, folder sidecars and manual edits. No paid enrichment, commercial streaming search or metadata provider is connected. Network shares are best effort. Watcher delivery depends on the filesystem. Jellyfin refresh is manual, apart from initial load and source changes.
- Artwork caching is memory-only. The app virtualizes horizontal rows, loads catalog metadata into memory and scans again on local changes. No measured 60 FPS guarantee. Theme files cover visual settings and omit device paths, media and credentials. Glass uses CSS backdrop blur and saturation.

## Release inspection

The NSIS wrapper and portable ZIP both contain the same x64 CineOS.exe and resources/app.asar as the unpacked build, checked byte for byte. The NSIS bootstrap itself is a 32-bit Windows program carrying the 64-bit application. The executable inspection checks resource metadata and file consistency. A Windows installation and launch remain outstanding.
