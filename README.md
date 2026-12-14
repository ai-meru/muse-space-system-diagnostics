# muse-space-system-diagnostics

[Japanese](README.ja.md) | **English**

A Muse Space for health-checking AI agent resident files (AGENTS.md, SOUL.md, MEMORY.md, and similar files). Distribution, documentation, and releases.

## Summary

This space measures the state of the resident and memory files in your Muse
environment, runs a diagnosis against the measurements, and shows the results
in a dashboard. Items that need a decision are presented for review; agreed
fixes are applied by agent tasks with a backup and a hash re-check, and items
you decide to leave as-is are recorded so they stop resurfacing.

## What's inside

| Path | What it is |
| --- | --- |
| `app/` | The space's source (client / server / drizzle), with `space.json`, `package.json`, and the lock file |
| `manifest.json` | Package information (package_format 1, version 0.1.0) |
| `INSTALL.md` | The installation procedure |
| `SHA256SUMS.txt` | SHA-256 of every file under `app/` |

## Requirements

- A Muse environment (platformVersion 33; see Status and known limitations below)
- bun 1.3.10

## Install

Give this repository's URL to your Muse and ask it to install the space.
The canonical procedure is [INSTALL.md](INSTALL.md); machine-readable
details are in [manifest.json](manifest.json).

- No shell scripts are included (installation imports the source as-is
  through Muse's space builder)
- No user data is included (the installed space starts empty)
- No managed cron jobs are declared by this space

## Usage

After installing, open the space using the link (`hatch://s/<slug>`) presented by Muse (the installed space starts empty):

- Have the hosting Muse environment's agent measure the resident and memory files (`AGENTS.md`, `SOUL.md`, `MEMORY.md`, and similar files), run a diagnosis against the measurements, and view the results on the dashboard.
- Review the items presented for a decision: agreed fixes are applied by agent tasks with a backup and a hash re-check, and items you choose to leave as-is are recorded so they stop resurfacing.
- Display times follow the user's timezone held by Muse (`Timezone` in `USER.md`, or `home_tz` in `timezones.yaml`) once a task retrieves and saves it to the space; until saved, times fall back to the device's local timezone.

## What is NOT in this repository

This is a distribution package of the space's source only. Personal files
that live alongside the space in a real Muse home — measurement snapshots,
diagnosis history, the author's operational notes for this space, credentials,
and similar — are deliberately not included, and will not be added.

## Status and known limitations

- The source was created on platformVersion 33; other versions need
  re-verification.
- Dependencies include paths inside the Muse environment (the `@hatch/space-sdk`
  package under `/opt/hatch`, and `lucide-react` under an environment-local
  `space-deps` path, both recorded in `package.json` / `bun.lock`).
- The diagnosis targets the hosting environment's own files, so what is
  measured and flagged varies with the recipient environment.
- Display times follow the timezone your Muse holds for you (the Timezone
  in USER.md, or `home_tz` in timezones.yaml), once a task has recorded it.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Meru.
