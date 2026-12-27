# dj thermo

View, measure and export the radiometric photos from DJI's thermal drones, on a Mac or a Windows PC.

dj thermo opens the thermal photos (R-JPEGs) a Matrice 4T or Mavic 3T takes, one shot or a whole flight at a time. It lays the thermal image over the drone's visual photo, colors the temperatures the way you choose, lets you outline regions by hand or with Segment Anything, reads their temperatures, and exports the result. Everything runs on your computer, with no account, no uploads and no internet connection.

![The dj thermo viewer on Windows: a roof seen from above, its temperatures in the Spectral palette over the aligned visual photo, with an area probe around the roof reading max 65.5, min 29.2 and average 58.5 °C. The side panel shows the image's measurement settings, a histogram with the temperature band and the render settings](docs/images/viewer.jpg)

## What it does

- **Opens a whole flight.** Point it at a folder or the drone's SD card, and it pairs each thermal photo with the visual photo taken with it and shows the shots as a grid.
- **Colors temperatures your way.** Absolute, equalized or isotherm color mapping, seven palettes, and a temperature band you can fix in °C, so every roof in a flight uses the same colors.
- **Lines up the visual photo.** The drone's visual photo is aligned under the thermal image automatically, at the opacity you choose.
- **Measures regions.** Point readings, and area probes with their max, min and average. Masks limit the histogram and colors to the pixels you care about, and **Auto** outlines an object from one click.
- **Exports.** PNG pictures as shown, or R-JPEGs that keep the temperature data. Export one shot, or a whole selection with each shot's own settings.

## Is it for you?

It fits if you fly a DJI Matrice 4T or Mavic 3T and want to inspect and report on its thermal photos on macOS (Apple silicon) or Windows 10 or 11 (x64).

It doesn't read video or photos from other cameras, and it doesn't save your work: settings, masks and probes last until you close the app, and only exports are written to disk. [Overview](docs/overview.md) lists the limits.

## Get started

1. **[Install](docs/install.md)** the dmg or the Windows installer from [Releases](https://github.com/vicgarcia/dj-thermo/releases). The app isn't code signed, so the page shows how to get past the first-launch warning.
2. **Open a flight:** a folder of photos or the drone's SD card. [Opening images](docs/opening.md) covers every way in.
3. **Open a shot** to adjust it, measure it and export it, as [The viewer](docs/viewer.md) describes.

## Documentation

[Overview](docs/overview.md) · [Install](docs/install.md) · [Opening images](docs/opening.md) · [The viewer](docs/viewer.md) · [Masks and probes](docs/masks-and-probes.md) · [Exporting](docs/exporting.md) · [Temperatures](docs/temperatures.md) · [Troubleshooting](docs/troubleshooting.md) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

dj thermo is an independent project, not made or endorsed by DJI.
