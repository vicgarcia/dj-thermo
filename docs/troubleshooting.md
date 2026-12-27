# Troubleshooting

## Installing and starting

| What you see | What to do |
|---|---|
| macOS says it can't verify dj thermo, or that it can't be opened | Open **System Settings → Privacy & Security** and click **Open Anyway**. The app isn't notarized ([Install](install.md#macos)) |
| Windows SmartScreen says it protected your PC | Click **More info → Run anyway**. The installer isn't code signed ([Install](install.md#windows)) |
| No **Open in dj thermo** when you right-click a folder on Windows 11 | Choose **Show more options**: Windows 11 puts other apps' entries there |
| Opening a photo from Explorer or Finder doesn't open a new window | It isn't meant to: it goes to the window that's already open. **File → New Window** opens another |

## Opening images

| Message | What it means |
|---|---|
| *No thermal images were found.* | The folder has no thermal photos with the drone's own names (`DJI_..._T.JPG`). Renamed photos open only when you pick them directly with **Open Image** |
| *... is not a radiometric thermal image.* | The file is an ordinary JPEG, such as a visual photo, or a thermal photo saved without its temperature data |
| *No thermal image was found next to ...* | You opened a visual photo on its own, and its thermal photo isn't in the same folder |
| *Neither ... nor ... is a radiometric thermal image.* | Of two files opened together, at least one must be a thermal photo |
| *... could not be read. Check its permissions.* | The folder can't be listed with your account's permissions |
| *Only the first 50,000 images were listed.* | The folder is bigger than one scan lists. Open its subfolders separately |
| *N unpaired files skipped*, in the grid's status bar | Visual photos with no thermal partner, and JPEGs not named by the drone. They aren't shown. [How pairing works](opening.md#how-photos-are-paired) |
| *Can't read ...* in the viewer | The thermal photo is damaged or not an R-JPEG the app understands |
| *... took over a minute* | Decoding or aligning a shot timed out. Try the shot again; if it keeps happening, [report it](../CONTRIBUTING.md#reporting-a-bug) |

## The visual underlay

| Message in the Underlay panel | What it means |
|---|---|
| *Underlay unavailable: no 35 mm focal length in the exif* | The visual or thermal photo has lost its camera details, usually because it was edited or re-saved by another app. Use the files straight from the drone |
| *Underlay unavailable: ...* with another reason | The visual photo couldn't be read or aligned. The rest of the shot works without it |
| *weak match, check alignment* | The fit found few edges to line up, as over water or a featureless roof. Check the underlay by eye, or turn it off |

The alignment can't be adjusted by hand.

## Auto

| Message in the Masks or Probes panel | What it means |
|---|---|
| *Loading the auto-select model…* | Segment Anything is still loading after startup. It usually takes a few seconds, longer on computers without WebGPU or while a shot is opening |
| *Ready · CPU (slow)*, maybe with *(no WebGPU)* | It's working, but on the processor, because the graphics chip isn't available to it. Each new shot's first click takes several seconds |
| *Auto unavailable: Segment Anything model files are missing ...* | The model files aren't in the app. Reinstall it. Building from source needs `npm run fetch-model` first |
| *Auto unavailable:* with another reason | The model couldn't load. **Auto** stays off until you restart the app |

## Exports

| What you see | What it means |
|---|---|
| *N exported without the visual underlay*, after a batch | Those shots' visual photos couldn't be aligned; the summary lists why. They were exported without it |
| A file named `... (2).png` | A batch never overwrites: the name was taken, so the new file got a number |
| An exported R-JPEG won't open in DJI's apps | dj thermo writes a slimmed-down R-JPEG that keeps the temperatures and drops the rest ([what it keeps](exporting.md#what-an-r-jpeg-keeps)). DJI's apps may refuse it |

## Still stuck

[Open an issue](https://github.com/vicgarcia/dj-thermo/issues). [Contributing](../CONTRIBUTING.md#reporting-a-bug) says what to include, and what not to post.
