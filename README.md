# CineOS

A controller-first Windows media center for local files and Jellyfin. Start on a silent, 30-second orbital flyover, connect a server or choose a movie folder. No CineOS account, startup service, shell changes, advertising or analytics.

![Home with Orbital and favorite applications](docs/Home.jpg)

## Install on Windows x64

1. Download the versioned Setup executable or Portable ZIP. The preview is unsigned. Verify its SHA-256 against the accompanying release report. Follow your organization's Windows security policies.
2. Run Setup for shortcuts and normal removal through Windows Installed apps. For the portable download, extract the **entire folder** before running CineOS.exe. Both variants keep settings under the current Windows profile. Neither needs Node.js.
3. Press a button on your gamepad. Choose Start watching to skip configuration. Switch fullscreen with F11 or Quick settings. The included original short film works offline.
4. Choose Library → Add media folder for local files, or Settings → Servers for Jellyfin. Set up Windows file dialogs with a keyboard or mouse if needed.

![Optional first-run choices](docs/Setup.jpg)

## Google TV emulation (experimental, Windows x64)

CineOS can start a Google TV or Android TV virtual device using Google's Android Emulator. Existing streaming shortcuts still use the in-app web viewer. For Android apps, open **Apps → Google TV**.

1. Install [Android Studio](https://developer.android.com/studio) and select Android SDK Command-line Tools (latest) in SDK Manager. Enable virtualization and [Windows Hypervisor Platform](https://developer.android.com/studio/run/emulator-acceleration) and restart Windows if prompted.
2. Select **Run TV setup**. Read the license prompts in the Windows console. The included tools/Setup-Google-TV.bat downloads the emulator, platform tools and API 36 Google TV x86_64 image into the default SDK and creates CineOS_TV at 1080p. Allow several GB. For a custom SDK, set ANDROID_HOME before launching CineOS or run the script with the quoted SDK folder as its first argument. Alternatively create a TV with [Device Manager](https://developer.android.com/studio/run/managing-avds).
3. Select **Refresh**, choose your device and press **Start emulator**. Complete first boot in the standalone emulator window. Keep it restored. If detection times out, refresh once Android has started.
4. Choose **Open TV Home** or an installed app. **Install APK** accepts a single compatible APK you trust and are entitled to use. Only apps with TV launcher entries appear in the list. Store access, CPU compatibility, account login and protected playback vary. This preview provides no device certification or DRM workaround.
5. Choose **Watch in CineOS** to mirror the emulator into CineOS. If the view fails, use the separate emulator window. Press D-pad to move, A to select, B to go back, X for play/pause, Y for Android Home, bumpers for previous/next and triggers for rewind/forward. View or Menu leaves the mirror. Choose **Shut down TV** twice to stop the device. Closing CineOS leaves the emulator running.

The screenshot below uses simulated SDK responses. No Android runtime, Google TV image or provider apps are bundled.

![Google TV control screen with test entries](docs/GoogleTV.jpg)

## Controls

| Xbox default | Keyboard | Action |
| --- | --- | --- |
| D-pad or left stick | Arrow keys | Move focus |
| A | Enter or Space | Activate |
| B | Escape or Backspace | Back |
| X | X | Search outside playback |
| Y | Y | Quick settings |
| LB / RB | [ / ] | Previous / next category |
| LT / RT | Page Up / Page Down | Page through a row |
| Menu | F10 | Title or app options, playback settings during a film |
| View | Home | Home |
| Quick settings → Toggle fullscreen | F11 | Fullscreen |

The virtual keyboard accepts physical typing, Enter to submit and Escape to cancel. Use the controller to select on-screen letters, Shift, symbols, Space, Backspace, explicit Paste and Done. Under Controllers, choose a physical control and press its replacement to swap functions. Reset mapping restores defaults. Vibration depends on the exposed actuator. Standard Gamepad mappings are expected. Pair Bluetooth controllers in Windows first.

![Controller keyboard](docs/Keyboard.jpg)

## Libraries

- Local discovery recognizes common video and audio extensions. Name episodes like Show.S01E03.mkv and movies like Title (2026).mp4. Put Title.jpg or Title.png beside Title.mp4, or use poster.jpg or folder.jpg. Title-fanart.jpg or fanart.jpg supplies a wide backdrop. Title.vtt provides a subtitle track. Matching names include the full basename. Open details for manual edits.
- Enter the full Jellyfin base URL, including any reverse proxy prefix. Use trusted HTTPS. Plain HTTP exposes credentials and media in transit. Each URL has one active account. Adding the same URL again replaces its session. Selecting Remove disconnects the local profile. Revoke sessions in Jellyfin if needed.
- Refresh libraries in Servers after remote changes. Unified search runs against indexed items and app names. Recommendations prioritize unwatched titles, favorites and recency. Commercial catalogs are never queried.
- Crunchyroll is included in Apps, search and the default favorites row. If you have customized the row, select Settings → Favorite apps → Crunchyroll to pin it.
- Select Jellyfin to browse connected libraries inside CineOS. If you have no server, the tile offers setup. Custom websites and executable shortcuts still open in Windows.
- Adjust rows, favorites, palette, animation, background, poster size, controls and sounds under Settings. Appearance exports validated visual settings only. Operating system settings open externally.

![Playback controls](docs/Playback.jpg)

## Streaming from the couch

YouTube opens at its TV address with a generic Smart TV browser profile applied before navigation. The TV profile label identifies the request. YouTube chooses which interface to serve. On the TV route, use the D-pad and A to navigate, B to go back and View to leave. Press Menu or Y for **Switch to desktop layout**. Choose **Try Smart TV layout** to switch back. Reopening the tile starts in TV mode. The external browser handoff opens regular YouTube.

Other providers keep their existing web fallback. The profile does not change subscription, codec, DRM or playback capabilities. Only pair YouTube using a code displayed on your own device.

![YouTube controller menu in the renderer test](docs/YouTubeMenu.jpg)

### Web fallback controls

| Control | Service view |
| --- | --- |
| Left stick | Move the mint pointer |
| A | Click while the pointer is visible, otherwise Enter |
| D-pad | Arrow keys |
| LB / RB | Previous or next focusable element |
| LT / RT | Page up or down |
| X | Space |
| Menu or Y | Resume, previous page, retry, fullscreen, browser handoff or exit |
| B | Dismiss the service menu or return to the launching tile |
| F10 | Open the service menu with a keyboard |

The menu is available even when a provider blocks a redirect. Sign-in may require a keyboard. Embedded DRM, pop-up login and third-party authentication may be unavailable. Choose **Open in default browser** to start a separate browser session at the provider's home address. Sessions do not transfer. Use each service's own sign-out controls on a shared PC. The CineOS strip hides after ten idle seconds and returns on input. HTML fullscreen also hides the strip.

![Built-in service menu shown with the simulated desktop bridge](docs/ServiceMenu.jpg)

## Playback

The integrated player uses Chromium's available codecs. Try WebM with VP9 or a compatible MP4. Codec support depends on the packaged runtime and system. If local playback fails, open the file in Windows after associating a compatible player such as VLC. External playback has its own controls and history. Jellyfin can attempt progressive H.264/AAC transcoding at a selected bitrate. Switching audio requests a transcode. This requires server permissions and a compatible source. Some streams cannot seek or resume. Text subtitle support excludes bitmap tracks. Local multi-audio and embedded subtitle selection require an external player.

## Build and test

Install Node.js 24 LTS, Go 1.24 or newer and Git for Windows. Go builds the bundled Windows session mixer. Packaged apps need no Go installation. Run Setup.bat once, then Dev.bat to build and open the desktop app. Build.bat checks the source and produces Windows x64 packages in release. The equivalent commands are below.

```powershell
npm ci
node node_modules/electron/install.js
npm run lint
npm test
npm run dist
node scripts/verify.mjs
```

For the optional browser smoke test, build first and set CHROME to a Chromium executable. Run npm run test:ui and node tests/upgrade.mjs. It uses a test bridge, synthetic gamepad input and a deliberately missing file. Set FAST=1 to preserve existing screenshots. The separate Windows workflow saves packages as workflow artifacts.

## Publish from Windows

Create an empty GitHub repository and install Git Credential Manager with Git for Windows. Configure your Git author identity. Run Push-CineOS.bat, check the suggested owner/repository and press Enter to publish. GCM handles authentication. The script never creates a public repository or embeds a token. It remembers the last successful destination in %LOCALAPPDATA%/CineOS-Publish.

A source ZIP uses a retained clone under that directory. A Git checkout uses its current branch. A conflicting origin, pending staged files, unexpected remote changes or an unfamiliar populated destination stop publication. Review and merge in Git before continuing. Only paths in scripts/files.json are staged. Update that list for new files and handle deletions explicitly in Git. The helper never force pushes. See [Contributing](CONTRIBUTING.md).

## Project

[Architecture](docs/Architecture.md) · [Test record and limitations](docs/Verification.md) · [MIT license](LICENSE) · [Third-party notices](NOTICES.md)

### 0.3.3 framebuffer preview
Google TV uses the emulator's authenticated local gRPC streamScreenshot API, native-size lossless RGBA frames, rather than DWM. Presentation follows the display refresh with a bounded latest-frame queue; actual FPS depends on emulator and IPC throughput. Existing running devices must advertise a token; if not, restart normally with `-grpc-use-token` added to the known working launch command. No SDK downloads or userdata reset are required. Windows runtime and actual emulator compatibility remain untested. The portable package retains prior executable metadata.

### 0.3.5 framebuffer performance preview
The authenticated loopback gRPC stream uses larger HTTP/2 receive windows and direct message assembly. The preload uploads native RGBA frames to a reusable WebGL texture, with a 2D fallback. Diagnostics include received, dropped and acknowledged frame counts and average acknowledged FPS (not measured monitor refresh). No AVD configuration or SDK changes. Windows runtime performance remains unverified.

### 0.3.8 hardware rendering preview
Based on 0.3.5 live RGBA streaming. Managed CineOS_TV launches headless with host GPU rendering. The first managed launch upgrades the old renderer preference; later explicit choices persist. Recover 1080p graphics selects SwANGLE. Configuration backups and userdata preservation remain in place. Headless Windows operation requires local verification.

## Google TV audio in 0.3.13

If Android reports a fixed level or playback is too quiet, choose Apps → Google TV → Enable boost, then Watch in CineOS. Start at low speaker volume. Move the right stick vertically or tap + or − to adjust gain in 3 dB steps. The setting remembers which TV uses boost. Gain starts at +6 dB on each CineOS launch and tops out at +30 dB.

Boost requests 48 kHz stereo PCM over the emulator's authenticated local streamAudio API. The CineOS audio path uses a short buffer, dynamics compression and peak limiting. It only plays during Watch in CineOS. A small delay is possible. If you hear two copies, open Windows mixer and mute just the Android Emulator or QEMU session, leaving CineOS audible. Restore that session when switching back. Disable boost returns the volume buttons to Android. When boost is playing, CineOS-Mixer temporarily mutes the selected emulator process through Windows Core Audio. It restores sessions it muted on exit or when playback stalls. Previously muted sessions stay muted. An initial brief overlap is possible while the session is detected. If matching fails, the original output remains available.

A silent source cannot be amplified. Some emulator versions or apps may provide no audio packets. If a stream fails, check the original emulator sound and retry Watch in CineOS. No SDK setup or graphics reset is required.

![Google TV boost enabled with simulated device](docs/AudioBoost.jpg)

Run npm test for local gRPC fixtures and volume controls. Run node tests/audio.mjs with CHROME pointing to a Chromium executable to measure synthetic PCM through the preload audio graph. Neither test requires an Android image.

## Typing in Google TV 0.3.14

Open a search field with Xbox A or Enter. Type on a physical keyboard, or click the right stick (F2) for the controller keyboard. Choose Done to send the text, then press Enter or A to submit in the TV app. B cancels the overlay. Backspace deletes one character. Escape goes back. X and Y on a physical keyboard now type letters. The Xbox buttons still control playback and Home.

In direct typing mode +, = and - remain volume shortcuts. Use the on-screen keyboard for those symbols. The emulator's authenticated sendKey API accepts printable ASCII in this integration, up to 512 characters per submission. Android keyboard layouts and app-specific search widgets can affect input. The controller text preview is visible, so avoid using it for passwords.

## TV audio buffering in 0.3.15

Boost now plays a continuous stereo stream on the audio thread. It buffers about 96 ms before starting, corrects small differences between the two clocks, fades when data runs out and blends back to live audio after a long stall. This can add a little latency. Chromium falls back to scheduled buffers if the worklet cannot load. The default +6 dB level, +30 dB ceiling and Windows session mixer remain in place. If only loud passages sound rough, reduce boost one or two steps.

Run npm test for simulated burst, underrun and recovery cases. After npm run build, set CHROME to the Chromium executable and run node tests/audio.mjs to test both playback paths.

## TV audio recovery in 0.3.16

A disconnected audio stream now retries up to five times while the video stays open. CineOS keeps the selected gain, releases its temporary mixer mute during recovery and can retry at 44.1 kHz. Empty messages and isolated corrupt packets no longer stop playback. A long pause alone does not trigger a restart.

If the problem recurs, press View and open Advanced diagnostics. TV audio (last view) shows the rate, packet count, skipped packets, connection attempts and last failure. Reopening Watch starts a new session. The diagnostics summary does not contain audio data or authentication tokens.

## TV click suppression in 0.3.17

When boost is enabled, CineOS checks incoming stereo samples before amplification. It interpolates isolated spikes and brief runs of zero samples, and smooths large steps between packets. This is a local heuristic and may soften a sharp transient. It cannot recover missing content or fix distortion already present in the source.

After repeated underruns the audio worklet increases the starting buffer in 32 ms steps up to about 192 ms at 48 kHz. A longer pause returns it to normal. This may add some audio delay on a busy machine. Press View after playing a video, then choose Advanced diagnostics. Output shows the playback path, underruns and backlog resets. Channel repairs counts detected anomalies per channel, not audible clicks. No samples are recorded.

The synthetic regression fixture in tests/repair.test.mjs checks a clean reference wave and deliberately damaged packets. It does not measure a Windows sound card.

## Android Direct in 0.3.18

Boost now defaults to Android Direct. When you select Watch in CineOS with boost enabled, CineOS asks the selected local TV emulator to route its audio output through a temporary scrcpy 5.2 server. This avoids the emulator's streamAudio path while leaving video and input unchanged. The helper is included in the download. It runs through the configured Android SDK's ADB with video, microphone input and device controls disabled. It installs no APK. Audio is played live over a local forwarded socket at 48 kHz, stereo, 16-bit. No audio files are saved.

CineOS removes its temporary JAR and forwarding rule on normal exit. An abrupt shutdown or disconnected device can prevent cleanup. The direct audio source can have a different level. Start with low speaker volume at +6 dB before increasing boost. Some apps may restrict audio capture. On connection failure CineOS tries the previous audio path automatically. Select Use emulator audio from the TV menu to prefer that path manually. Disable boost to leave audio entirely with the emulator.

Advanced diagnostics shows the last route and peak signal level. If audio is still distorted, a short video of the symptom with the route and gain shown is useful. Avoid including private material.

The bundled Apache-2.0 server is pinned by SHA-256 in desktop/direct.cjs. See NOTICES.md. Development builds require the vendor directory from this archive.
