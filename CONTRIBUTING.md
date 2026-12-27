# Contributing

Bug reports and pull requests are welcome. For anything larger than a fix, open an issue first, so we can agree on the approach.

## Reporting a bug

Say what you did, what you expected and what happened. Include:

- your OS and its version, and the dj thermo version (on macOS, the **Help** menu shows it; on Windows, **Settings → Apps → Installed apps**);
- which drone took the photos;
- any message the app showed, word for word.

**Think before you attach a photo.** A drone photo carries the GPS position it was taken at, the drone's serial numbers and its flight data, and a picture of someone's property. Don't attach one to a public issue unless all of that is fine to publish. Say in the issue that you have a sample, and we can arrange to share it privately. A screenshot of the app is often enough, and carries none of that.

## Working on the code

You need [Node](https://nodejs.org/) 22 or later and Git, on macOS (Apple silicon) or Windows.

```sh
git clone https://github.com/vicgarcia/dj-thermo
cd dj-thermo
npm install
npm run fetch-model        # the Segment Anything model, once (about 184 MB)
npm run dev                # the app with hot reload
```

Without the model the app still runs, with **Auto** turned off.

| Command | What it does |
|---|---|
| `npm run lint && npm run typecheck && npm test` | oxlint, TypeScript and the unit tests. Run them after every change |
| `npm run e2e` | Builds the app and runs the Playwright tests against it, a few minutes |
| `npm run dist` | Builds the installer for the OS you're on, in `dist/`: the arm64 pkg on macOS, the x64 setup.exe on Windows |

CI runs all of these except `dist` on Windows for every pull request. It doesn't test macOS, so if your change could behave differently there, run the tests on a Mac too.

[Architecture](docs/architecture.md) explains how the parts fit together, and [AGENTS.md](AGENTS.md) has the layout, the conventions and the pitfalls that have already cost someone an afternoon.

- **Keep `src/core/` free of DOM and Electron imports.** It runs in workers, the main process and the unit tests.
- **Keep the page untrusted.** New ipc methods check their caller and validate their arguments, and file access goes through the session allowlists in `src/main/access.ts`.
- **Change `src/shared/` deliberately,** in a commit of its own, because every part builds against it.
- **Scrub new sample photos** before committing them: GPS (EXIF and XMP), the XMP laser rangefinder target, and the serial numbers in EXIF, XMP and DJI's debug block.
- **Update the docs** in the same pull request as the behavior, and add a line to [CHANGELOG.md](CHANGELOG.md).
- **Style:** TypeScript strict, two-space indents, single quotes, no semicolons, lowercase comments that say why, and single-line lowercase commit messages.

## Releasing

Bump `version` in `package.json`, commit, then push a matching tag:

```sh
git tag v1.2.0 && git push origin v1.2.0
```

The release workflow builds the pkg on macOS and the installer on Windows, and publishes both as one GitHub release.
