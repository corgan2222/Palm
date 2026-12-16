# Palm

A Windows app that finds, checks, installs and removes GTA VI mods for the Vodka runner.

**Palm doesn't include or download GTA VI. Supply your own game files, then set your folders so Palm knows where to install mods.**

- **Vodka folder:** where `vodka.exe` is. Mods are installed here.
- **Game folder:** only read, to find your game version. Palm never changes game files.

"Find my folders" on the first screen looks for both. You can also pick them yourself and change them in Settings.

## Install

Download `Palm-setup.exe` from the [latest release](https://github.com/signup098ezxs/Palm/releases/latest) and run it. It installs for your Windows account only.

The file is not signed with a Windows certificate, so SmartScreen may warn the first time. Palm needs Microsoft's WebView2, which Windows 11 includes.

Palm updates itself when it starts. Every update is checked against Palm's signing key before it is installed. You can turn this off in Settings.

## What it does

| Page | What you can do |
| --- | --- |
| Home | See recently installed mods and anything that needs attention |
| Discover | Search, filter and sort GTA VI mods, and install one with a click |
| Installed | Switch mods on or off, update, uninstall, install from a file, manage mods you added by hand |
| Downloads | Progress, pause, resume, cancel, retry |
| Settings | Folders, sources, colours, sounds, backups and undo, log |

**Install** downloads the best file for Vodka, verifies it, checks it against your setup and puts the files in place. Palm asks you something only when there is a conflict, a missing dependency such as VISE, several versions to choose from, or a mod its author shares in a way that must be done by hand.

### What the colours mean

- **Green, "No known conflicts":** nothing Palm can check is wrong. This is not proof that the mod works.
- **Yellow, "Potential issues":** Palm stops and asks before installing.
- **Red, "Conflict found":** Palm will not install until it is solved.

Each point shows how Palm knows: checked on your PC, stated by the author, reported by testers, or no information. "Works on Vodka" comes only from PortWatch tester reports. Their versions may differ from yours.

### How installs stay safe

- Archives (ZIP, RAR, 7Z) are unpacked to a temporary folder first. Unsafe paths, links and oversized archives are refused.
- Files in a mod are never run. Programs, scripts and stand-in system libraries such as `xinput1_4.dll` are left out, and listed. VISE is the exception: its loader is installed from VISE's own release, after its checksums are verified.
- Every file that will be replaced or removed is copied first. A journal is written before any change, so an install cut off by a crash is undone at the next start.
- Uninstall removes only files Palm installed and you have not changed. Settings > Backups can undo any change.
- Palm does not install or remove mods while Vodka is running.

## Where mods come from

| Source | How |
| --- | --- |
| [PortWatch](https://portwatch-vi.xyz/mods/) | Its public catalogue file, read at most every 2 hours. Files come from each mod's own GitHub, Codeberg, CodeFloe or GitLab releases. |
| GitHub | Repositories tagged as GTA VI mods, read at most every 6 hours. Not reviewed by anyone, and labelled so. |
| Your own links | Any public GitHub repository with releases |
| gta6-mods.io, GameBanana, modland.net, libertycity.net | Link only. They do not allow automated access, or have no GTA VI mods to offer it for. |

A listing appears in Discover only after Palm has established two things: that it is for GTA VI, and that it has a file Palm can install. Proof is the listing naming GTA VI, the project's README naming it, or a tester running it in GTA VI. Sites and mods for older GTA games are not accepted.

Preview pictures are the ones the author published, from the listing or the project's README. Mods without one say so.

Listings and pictures are stored, so Palm still shows them offline.

## Limits

- Runners and launchers are not listed, because they are not mods. VIper mods are not supported: they are only released through VIper's own launcher.
- Mods that unlock GTA+ are refused.
- Mods that replace the game's `.rpf` archives are refused.
- Many mods don't state a game or loader version. Palm says so instead of guessing.
- Warnings read from a mod's description can be wrong, so wording alone never blocks an install.
- GitHub allows 60 anonymous requests an hour. After that, Palm shows stored data and says when it can ask again.
- Palm cannot tell whether a mod is malware. Mods run as programs with your account's access, so install only from authors you trust.

## For developers

Rust and Tauri 2 do all file work. React and TypeScript draw the interface.

```
src-tauri/src/
  app.rs         commands, settings, start-up, log
  detect.rs      finds Vodka and the game
  runner.rs      reads a Vodka folder; on/off switches
  sources/       one file per source; forge.rs reads releases
                 and facts.rs decides which listings are proven
  net.rs         cached, rate-limited requests
  downloads.rs   queue, pause, resume, checksums
  archive.rs     safe unpacking
  plan.rs        decides which file goes where
  compat.rs      builds the report
  policy.rs      what Palm declines to list or install
  library.rs     install, update, uninstall, switch, undo, records
  txn.rs         journal, backups, crash recovery
src/             interface; pages/ has one file per page,
                 install.ts runs a one-click install, sound.ts makes the sounds
```

To add a source, implement `Source` in `sources/` and register it in `sources/mod.rs`, after opening the site and confirming it lists real GTA VI mods and permits automated downloads. To support another archive layout, add a case and a test in `plan.rs`.

```powershell
npm install
npx tauri dev          # run
cargo test             # in src-tauri
npx tauri build        # installer in src-tauri/target/release/bundle/nsis
```

### Release a new version

Raise `version` in `src-tauri/Cargo.toml` and push to `main`. GitHub Actions tests, builds, signs and releases it, using the body of the last commit as release notes. A push without a new version is only tested.

The workflow needs the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Without that exact key, installed copies refuse the update.

Data is in `%APPDATA%\app.palm.modmanager`: settings, records, backups, cache and `palm.log`. Set `PALM_DATA` to use another folder, for example for testing. Uninstalling Palm leaves your mods in place.
