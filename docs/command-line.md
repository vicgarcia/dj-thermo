# Command line

`dj-thermo` renders thermal photos to PNG without opening the app, for scripts and for AI agents. It uses the app's own code to read, align and color photos, so a render matches the app's batch export apart from tiny differences in how the visual photo is resampled and how the legend's text is drawn. Masks and probes need the app.

[Installing the app](install.md) installs the command too. Open a new terminal afterwards and try:

```
dj-thermo --help
```

From a checkout, `npm run build` and then `node out/main/cli.js` is the same command.

## Rendering

```
dj-thermo render <files or folders> --out <folder> [options]
```

Give it a thermal photo, a thermal and visual pair, or a folder. Unlike the app, a thermal photo named on its own brings the visual photo that belongs to it; `--thermal-only` leaves it out.

| Option | What it does |
|---|---|
| `--out <folder>` | Where the PNGs go. Created if missing; nothing in it is overwritten |
| `--thermal-only` | Leaves the visual photo out |
| `--mode abs\|eq\|iso` | Absolute, Equalized or Isotherms. Default `abs` |
| `--step <c>` | The isotherm step in °C. Default 1 |
| `--palette <name>` | `inferno` (default), `viridis`, `turbo`, `coolwarm`, `Spectral_r`, `gray` (White Hot) or `gray_r` (Black Hot) |
| `--band auto\|<lo>:<hi>` | Each photo's own full range (default), or a fixed band in °C such as `20:45` |
| `--outside gray\|dim\|clear` | How pixels outside the band look. Default `gray` |
| `--opacity <0-1>` | The thermal layer over the visual photo. Default 0.6 |
| `--no-legend` | Leaves the legend out |

Files are named [as the app names them](exporting.md#file-names).

## Reading temperatures

```
dj-thermo info <files or folders>
```

This prints each photo's lowest, highest and mean temperature, the range the middle 90% of its pixels cover, its camera, and whether it has a visual photo.

## Scripts and agents

`--json` prints one JSON object on standard output for either command. Warnings and errors go to standard error. The exit code is 0 when every photo worked, 1 when some or all failed, and 2 for bad arguments or when there was nothing to read.

[SKILL.md](../SKILL.md) teaches an agent to use the command. Put it in a folder named `dj-thermo` where your agent looks for skills:

| Agent | Path |
|---|---|
| Claude Code | `~/.claude/skills/dj-thermo/SKILL.md` |
| Pi | `~/.pi/agent/skills/dj-thermo/SKILL.md` |
