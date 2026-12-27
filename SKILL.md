---
name: dj-thermo
description: Render DJI radiometric thermal photos (R-JPEG, names like DJI_..._T.JPG, from a Matrice 4T or Mavic 3T) to PNG and read their temperatures, with the dj-thermo command. Use when the user wants thermal drone photos turned into pictures, colored with a palette, limited to a temperature range, shown as isotherms, or laid over the matching visual photo; when they want the min, max or mean temperature of a thermal photo; or when you need to see what is in one.
---

# dj-thermo

`dj-thermo` reads DJI thermal photos and writes PNGs. It never changes the originals and never overwrites a file.

It is installed with the dj thermo app. Check that it is there with `dj-thermo --version`. If it isn't, tell the user to install the app from https://github.com/vicgarcia/dj-thermo/releases, version 1.2.0 or later, and open a new terminal; don't substitute another tool, because ordinary image tools see only the photo's preview picture, not its temperatures. From a checkout of the dj-thermo repository, `node out/main/cli.js` is the same command, after `npm install` and `npm run build`.

## Workflow

1. **Read the temperatures first.** They tell you which band to use.

   ```sh
   dj-thermo info <photos or folders> --json
   ```

   Each entry in `photos` has `minC`, `maxC`, `meanC`, `percentilesC` (`p5`, `p50`, `p95`), the camera's measurement `params`, and `visual`, the matching visual photo or null.

2. **Render.**

   ```sh
   dj-thermo render <photos or folders> --out <folder> --json
   ```

   Each entry in `rendered` has the PNG's path in `output`, the `band` used, the `alignment` with the visual photo, and `warnings`. Use `output` rather than guessing the name.

3. **Check the result.** Read `warnings` and `failures`, then open a PNG and look at it before describing it.

## Inputs

| You pass | You get |
|---|---|
| One thermal photo (`_T`) | That photo. Its visual photo (`_V`, `_W` or `_Z`) is found in the same folder |
| Two photos | One thermal + visual pair, whatever their names |
| A folder | Every thermal photo in it and its subfolders, each paired by name |

With a visual photo, the thermal colors are laid over it, aligned automatically, at 1280x1024. Without one, or with `--thermal-only`, the PNG is 640x512, the thermal sensor's own size.

## Render options

| Option | Values | Default |
|---|---|---|
| `--thermal-only` | leaves the visual photo out | off |
| `--mode` | `abs` linear, `eq` histogram equalized, `iso` isotherm steps | `abs` |
| `--step` | isotherm step in °C, with `--mode iso` | `1` |
| `--palette` | `inferno`, `viridis`, `turbo`, `coolwarm`, `Spectral_r`, `gray` (white hot), `gray_r` (black hot) | `inferno` |
| `--band` | `auto`, or `<lo>:<hi>` in °C such as `20:45` or `-5:12.5` | `auto` |
| `--outside` | pixels outside the band: `gray`, `dim`, `clear` (transparent, so the visual shows) | `gray` |
| `--opacity` | thermal layer over the visual, 0 to 1 | `0.6` |
| `--no-legend` | leaves the colorbar out | off |

## Choosing settings

- **Comparing photos:** give them all the same fixed `--band`. With `auto`, each photo is stretched to its own range, so the same color means different temperatures in different photos.
- **Low contrast because of one hot or cold spot:** set the band to about `p5:p95` from `info`.
- **Showing only what is hot:** set the band from the threshold up to `maxC`, with `--outside clear` over the visual photo, or `--outside gray` with `--thermal-only`.
- **Subtle differences:** `--mode eq`. Its colors are not linear in °C, so don't read temperatures off them.
- **Contour-like zones:** `--mode iso --step 2`, usually with `--palette turbo`.

```sh
# a roof survey, comparable from photo to photo
dj-thermo render ./flight --out ./renders --band 15:45 --json

# only what is above 40 °C, over the visual photo
dj-thermo render DJI_0005_T.JPG --out ./renders --band 40:65 --outside clear --opacity 0.8 --json
```

## Reading the results

- **Exit code:** 0, every photo worked, though there may be warnings; 1, some or all photos failed (see `failures`), and the others were still written; 2, bad arguments or nothing to read, with the reason on stderr and no JSON.
- **`rendered without the visual photo`** in `warnings` means the visual couldn't be read or aligned, so the PNG is thermal only.
- **`alignment.score`** is usually 0.3 to 0.5. A plain surface such as a bare roof can score below 0.2 and still be right, so when it is low, look at the PNG: edges in the two layers should line up.
- **Temperatures are the camera's own**, computed for the emissivity, distance, humidity and reflected temperature in `params`. Shiny metal, glass and wet surfaces read wrong. Say so when a conclusion depends on them.

## What it can't do

No masks, regions, spot readings or temperatures at a pixel: those need the dj thermo app. It has no video support and reads only DJI thermal photos.
