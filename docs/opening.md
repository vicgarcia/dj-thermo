# Opening images

## Ways in

| From | How |
|---|---|
| The home screen | **Open Image** (⌘O, Ctrl+O on Windows) picks one photo or a few. **Open Folder** (⇧⌘O, Ctrl+Shift+O) picks a folder, subfolders included |
| Anywhere in the app | The same two items in the **File** menu, or drop photos or folders on the window |
| Finder | **Open With → dj thermo** on a JPEG or a folder, or drop it on the Dock icon |
| Explorer | **Open with → dj thermo** on a JPEG, or **Open in dj thermo** on a folder or drive ([Install](install.md#windows)) |
| A terminal | `open -a "dj thermo" <paths>` on macOS, or `"%LOCALAPPDATA%\Programs\dj thermo\dj-thermo.exe" <paths>` on Windows (for a per-user install) |

Only one copy of dj thermo runs at a time. Opening photos from Finder, Explorer or a terminal while it's running sends them to the window you have open. **File → New Window** (⌘N, Ctrl+N) opens a second window at the home screen, to work on two flights side by side.

## What opens

| You open | You get |
|---|---|
| One thermal photo | That shot in the viewer, thermal only. Its visual photo isn't loaded until you ask: click **Load image** in the Image panel, which preselects the matching photo |
| One visual photo | The shot it belongs to, if its thermal photo is in the same folder |
| Two photos | One shot, whatever their names, as long as one of them is a thermal photo |
| More photos, or any folder | Every shot found, paired as below. One shot opens in the viewer, more open the grid |

## How photos are paired

In a folder, photos pair by the names the drone gives them, `DJI_<date and time>_<number>_<type>.JPG`:

- A thermal photo (`_T`) pairs with a visual photo in the same folder that has the same number and anything after the type letter (such as `_wp06`), and was taken within 10 seconds of it.
- If several match, it prefers `_V`, then `_W`, then `_Z`, and then the one taken closest in time.
- Each visual photo is used once. Visual photos left over, and JPEGs that aren't named by the drone, are skipped. The grid's status bar counts them.

Renamed photos still open when you pick them directly, as **Open Image** or two loose files: dj thermo reads the file to see if it's a thermal photo. A folder scan only looks at the drone's own names.

To pair a shot with a different visual photo, click the visual photo's name in the viewer's Image panel and pick another.

Folder scans skip hidden files, and the `$RECYCLE.BIN` and `System Volume Information` folders a Windows drive carries, so opening a whole SD card works. A scan lists at most 50,000 photos.

## The grid

A folder opens as thumbnails of the thermal render, one section per subfolder. The slider at the top sets the thumbnail size.

![The grid: six thumbnails of a flight in the Inferno palette, each marked T+V for a thermal and visual pair, with two of them selected. The Batch settings panel on the right reads Apply to 2 selected, and Export reads Export 2 selected](images/grid.jpg)

| To | Do this |
|---|---|
| Select | Click. ⌘-click (Ctrl-click) adds or removes one, ⇧-click selects a range |
| Move | Arrow keys. ⇧ with an arrow extends the selection. Space selects or deselects the focused shot |
| Select all, or none | ⌘A (Ctrl+A), or Esc |
| Open a shot | Double-click it, or press Enter |
| Close the folder | The back arrow at the top left |

### Batch settings

The **Batch settings** panel gives many shots the same render settings at once: mode, isotherm step, palette, temperature band, out-of-band style, legend, visual underlay and thermal opacity. [The viewer](viewer.md) explains each one.

The panel starts from the focused shot's settings (or the defaults). Change what you want, then click **Apply to**: it applies to the selected shots, or to every shot when none are selected. To compare roofs across a flight, choose a **Fixed** band in °C and apply it to all of them, so the same temperature gets the same color in every shot ([more](temperatures.md#comparing-shots)).

Thumbnails show only the thermal render. The underlay and the legend appear in the viewer and in exports.

**Export** at the bottom of the panel exports the selection, or every shot ([Exporting](exporting.md#batch-export)).
