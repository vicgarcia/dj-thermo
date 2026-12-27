# Temperatures

## Where the numbers come from

A thermal photo from a Matrice 4T or Mavic 3T holds a temperature for every point in a 640×512 grid, worked out by the camera when it took the photo. dj thermo reads those values and shows them in °C, unchanged: it doesn't correct, recalibrate or smooth them.

The picture you see in other apps is only a rendering. On a Matrice 4T it's 1280×1024, twice the grid in each direction, so one temperature covers 2×2 of its pixels. Readouts, probes and masks all work on the 640×512 grid.

For how accurate the values are, see DJI's specifications for your camera. The measurement settings below matter as much as the camera itself.

## Measurement settings

The camera turns the infrared it sees into temperatures using four settings, which you set on the drone (in DJI Pilot 2) before the flight. They're stored in each photo, and the viewer's Image panel shows them:

| Setting | What it means |
|---|---|
| **Emissivity** | How well the surface gives off heat, from 0 to 1. Most building materials, roofing and vegetation are around 0.9 to 0.95. Bare or shiny metal is much lower, and reads colder than it really is |
| **Distance** | How far the camera was from the subject, in meters, which sets how much of the signal the air absorbs |
| **Humidity** | The air's relative humidity, which also affects how much the air absorbs |
| **Reflected** | The temperature of what the surface reflects, usually the sky or the surroundings. It matters most for low-emissivity surfaces |

dj thermo can't change them. It shows the temperatures as they're stored in the photo, and has no way to recompute them with different settings. If a setting was wrong for the subject, the readings are off by however much that setting matters, so set them for what you're inspecting before you fly.

## How temperatures become colors

Three settings decide the colors, in the viewer's Mode, Thresholds and Render panels:

- **The band** is the range of temperatures that gets the palette's colors. By default it's automatic: each photo's own coldest to hottest pixel (or the masked pixels', with masks applied). Fix it in °C to show only what matters, such as 25 to 45 °C for a roof.
- **The mode** decides how colors spread across the band. **Absolute** spreads them evenly, so equal color steps are equal temperature steps. **Equalized** gives each color an equal share of the pixels, which brings out small differences but means colors no longer run evenly in °C. **Isotherms** paints the band in fixed steps, such as 1 °C.
- **The out-of-band style** decides how everything outside the band looks: grayscale, dimmed grayscale, or transparent over the visual photo.

![The same roof in Absolute, Equalized and Isotherms](images/modes.jpg)

Use Absolute to read values off the colors, and Equalized to spot patterns.

## Comparing shots

With an automatic band, every photo stretches its colors over its own range, so the same color means different temperatures in different photos. To compare a whole flight:

1. Open the folder.
2. In **Batch settings**, choose **Fixed** under Band and enter the range in °C.
3. Choose **Absolute**, so colors run evenly in °C.
4. With nothing selected, click **Apply to all**, then export.

Now the same temperature has the same color in every shot, and the legend on each export shows the same scale.
