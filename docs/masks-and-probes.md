# Masks and probes

Both panels draw on the image with the same tools, but they do different jobs:

| | What it's for | What a shape becomes |
|---|---|---|
| **Masks** | Limiting the histogram, the band and the colors to the pixels you care about, such as one roof | Part of the selected mask, added or subtracted |
| **Probes** | Reading temperatures: a single point, or an area's max, min and average | A new probe of its own |

Pick a tool in either panel to start drawing, and click it again to stop.

## Tools

| Tool | How to draw | In |
|---|---|---|
| **Point** | Click to pin a reading | Probes |
| **Rect** | Drag a rectangle | Both |
| **Polygon** | Click to add corners. Click the first corner, double-click or press Enter to close it | Both |
| **Brush** | Paint over the area. **Brush size** sets the width, 1 to 40 px | Masks |
| **Auto** | Click inside an object and Segment Anything outlines it ([below](#auto)) | Both |

## Masks

Shapes go into the selected mask, or into a new one when none is selected. **New mask** starts another. **Add** and **Subtract** choose whether a shape adds to the mask or cuts it away; holding Alt (Option on a Mac) while you draw subtracts too.

Each mask in the list shows its max, min and average temperature, its size in pixels and its share of the frame, and has:

- **a label** you can edit, which starts as the mask's id;
- **apply**, on for a new mask: whether it limits the rendering. With masks applied, the histogram and the band cover only their pixels, and everything else draws in the out-of-band style. With **Out of band** set to **Transparent**, that leaves only the masked area colored over the visual photo;
- **visible**: whether its colored tint shows on the image;
- **delete**.

Click a mask to select it. **Show masks** hides or shows every mask's tint at once.

![A polygon mask named roof drawn around the whole roof and applied, with Out of band set to Transparent: only the roof is colored, over the visual photo, under the mask's blue tint. The Masks panel lists roof at max 65.5, min 29.2, avg 58.7 °C, 161,604 px, 49.3% of frame](images/masks.jpg)

## Probes

**Point** pins a reading: the list shows the temperature at that spot and its coordinates. Every other shape becomes an area probe (A1, A2, ...) with its max, min and average temperature, its size in pixels and its share of the frame.

Labels are editable, and probes are drawn on the image and on exports with their labels and readings. **Show probes** hides or shows them, on screen and in exports.

![Probes on the roof: an area probe labelled east wing, outlined with Auto, reading max 65.5, min 49.3, avg 59.3 °C, and two point probes, P1 at 62.8 °C and P2 at 57.7 °C. The Probes panel lists all three](images/probes.jpg)

## Auto

**Auto** uses Segment Anything (SAM 2.1) to outline an object from a click. It runs on your computer, on the graphics chip through WebGPU when it can, otherwise on the processor, which is slower.

1. Pick **Auto** in the Masks or Probes panel.
2. Choose what it looks at with **Segment on**: **Thermal** (a grayscale picture of the temperatures) or **Visual** (the aligned visual photo, when the shot has one). The visual photo usually has sharper edges; the thermal one picks out hot and cold areas the photo can't show.
3. Click inside the object, or drag a box around it. A preview outline appears.
4. Refine it: click more points inside the object, or Alt-click (Option-click) a spot to exclude it.
5. Press Enter or **Accept** to keep it, or Esc or **Clear** to start over.

In the Masks panel the outline goes into the selected mask, added or subtracted; in the Probes panel it becomes an area probe.

![Auto in the Probes panel, segmenting on the visual photo: one click on the east wing of the roof, marked with a green dot, and Segment Anything shades the whole wing as a preview. The panel reads Score 0.83 and offers Accept and Clear](images/auto.jpg)

The model loads in the background when the app starts. Until it's ready, **Auto** is disabled and the panel says *Loading the auto-select model…*. Once it's ready, the panel shows *Ready · WebGPU* or, on the processor, *Ready · CPU (slow)*. If it fails to load, **Auto** stays off and the panel says why ([Troubleshooting](troubleshooting.md#auto)).

The first click on a shot takes longest, while the model studies the image; later clicks on the same shot are quick.

## Keys

| Key | While drawing |
|---|---|
| Enter | Close a polygon, or accept an Auto outline |
| Esc | Cancel the shape you're drawing, or clear an Auto outline |
| Backspace | Remove a polygon's last corner |
| Alt (Option) | Subtract, with a mask tool. Exclude a spot, with Auto |

Masks and probes belong to each shot and last until you close the app or open another folder.
