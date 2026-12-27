# The viewer

The viewer shows one shot: the image on the left, and the panels that control it on the right. Click a panel's title to collapse or expand it; the app remembers which are collapsed.

![The viewer, with the Image, Mode, Thresholds and Render panels on the right](images/viewer.jpg)

## Opening a shot

While a shot opens, a loading screen shows its steps: decoding the thermal photo, then aligning the visual photo. The editor appears once both are done, complete.

![The loading screen: Opening DJI_20260906112646_0004_T.JPG with DJI_20260906112646_0004_V.JPG, with Decoding the thermal image checked off and Aligning the visual image in progress](images/loading.png)
 If the alignment fails, the shot still opens without the underlay, and the Underlay panel says why. If the thermal photo can't be read, the viewer says so instead.

Opening a shot as the app starts takes longer, because Segment Anything is loading at the same time.

The bar above the image shows the shot's name and a back arrow: to the grid, or to the home screen when you opened a single photo or pair. In a folder, it also shows the shot's position (such as `3 / 6`), with arrows to step through; stepping wraps around at the ends. Hover over the image to read the temperature under the pointer.

## Panels

Settings belong to each shot and last until you close the app or open another folder.

### Image

The files the shot is made of, and the measurement settings stored in the thermal photo:

![The Image panel: the thermal and visual file names, then Size 640×512, Emissivity 0.95, Distance 5.0 m, Humidity 50%, Reflected 33.4 °C and Range 29.2 – 65.5 °C](images/image-panel.png)

| Field | Meaning |
|---|---|
| **Thermal**, **Visual** | The two files. Hover to see the full path. Click the visual photo's name (or **Load image**, when there's none) to pick a different one |
| **Size** | The temperature grid, 640×512 |
| **Emissivity**, **Distance**, **Humidity**, **Reflected** | The measurement settings the camera used. [Temperatures](temperatures.md#measurement-settings) explains them |
| **Range** | The coldest and hottest point in the photo |

### Mode

How temperatures map to colors:

| Mode | What it shows |
|---|---|
| **Absolute** | Colors run evenly from the bottom of the band to the top. Best for reading actual values |
| **Equalized** | Each color covers an equal share of the pixels, which brings out small differences where temperatures cluster. Colors no longer run evenly in °C |
| **Isotherms** | The band splits into fixed steps (**Band step**, 1 °C by default), so areas at the same temperature share one color and the edges read like contour lines |

![The same roof in the three modes, without the visual underlay: Absolute and Equalized in Inferno, where Equalized brings out more texture on the roof, and Isotherms in Turbo, where each 1 °C step is one flat color](images/modes.jpg)

Each mode remembers its own palette: Absolute and Equalized start on Inferno, Isotherms on Turbo.

### Thresholds

The temperature band: which temperatures get the palette's colors. The histogram shows how many pixels sit at each temperature, colored as they render.

- Drag across the histogram, move the **Lower** and **Upper** sliders, or type values to fix the band in °C.
- **Reset to full range** goes back to the automatic band: the coldest to the hottest pixel.
- When masks are applied, the histogram and the band cover only the masked pixels ([Masks and probes](masks-and-probes.md#masks)).

![A fixed band from 48 to 65.5 °C with Out of band set to Transparent: only the hottest roof faces and the driveway are colored, in the Spectral palette, over the visual photo. The histogram grays out the pixels below the band, and the Render and Underlay panels sit below it, with the fit line reading scale 0.990× nominal, shift (4, 2) px, edge score 0.24](images/band.jpg)

### Render

| Setting | What it does |
|---|---|
| **In-band palette** | Inferno, Viridis, Turbo, Cool Warm, Spectral, White Hot or Black Hot |
| **Out of band** | How pixels outside the band draw: **Grayscale**, **Dimmed grayscale**, or **Transparent**, which shows the visual photo through them. Transparent is offered only when there's an underlay |
| **Legend** | A color bar with the band's temperatures, in the bottom corner and in exports |

### Underlay

Shown when the shot has a visual photo. dj thermo crops and scales the visual photo to the thermal camera's view and draws it under the thermal image.

| Control | What it does |
|---|---|
| **Visual underlay** | Turns the underlay on or off |
| **Thermal opacity** | How much the thermal image covers the photo, 60% by default |

The line below says how the fit went: the scale against what the two lenses predict, the shift in pixels, and an edge score. Around 0.3 to 0.5 is a good fit. Below 0.15, it adds "weak match, check alignment": scenes with little texture, such as water or a flat roof filling the frame, can fool it. The fit can't be adjusted by hand.

### Masks, Probes

Outlining regions and reading their temperatures: [Masks and probes](masks-and-probes.md).

### Export

**Save PNG** (⌘E, Ctrl+E on Windows) saves this shot as it looks now: [Exporting](exporting.md).

## Keyboard

⌘ on a Mac is Ctrl on Windows.

| Key | Action |
|---|---|
| → or ⌘→ | Next shot |
| ← or ⌘← | Previous shot |
| Esc | Back to the grid, in a folder (with a drawing tool, it cancels what you're drawing first) |
| ⌘G | Show the grid |
| ⌘E | Save a PNG of this shot |
| ⌘O, ⇧⌘O | Open an image, open a folder |
| ⌘N | New window |

The drawing tools have their own keys: [Masks and probes](masks-and-probes.md#keys).
