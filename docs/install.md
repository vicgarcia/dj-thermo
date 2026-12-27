# Install

Download the latest version from [Releases](https://github.com/vicgarcia/dj-thermo/releases):

| You have | Download |
|---|---|
| A Mac with Apple silicon (M1 or later) | `dj-thermo-<version>-arm64.pkg` |
| A Windows 10 or 11 PC | `dj-thermo-<version>-x64-setup.exe` |

Each is about 300 MB, most of it the Segment Anything model, so **Auto** works without a connection. Both also install the [`dj-thermo` command](command-line.md), ready in any terminal opened afterwards.

## macOS

1. Open `dj-thermo-<version>-arm64.pkg`. macOS blocks it the first time, because it isn't signed or notarized with an Apple developer account.
2. Open **System Settings → Privacy & Security**, scroll to the message about the installer, and click **Open Anyway**. You do this once per version.
3. Follow the installer. It asks for your password, because it puts dj thermo in **Applications** and the `dj-thermo` command in `/usr/local/bin`.

Once it's installed, Finder offers dj thermo under **Open With** for JPEGs and folders, and you can drop photos or folders on its Dock icon. It never becomes your default image viewer.

## Windows

1. Run `dj-thermo-<version>-x64-setup.exe`.
2. If SmartScreen says it protected your PC, click **More info → Run anyway**. It warns because the installer isn't code signed.
3. Choose who to install it for. **Only for me** needs no admin rights and installs to `%LOCALAPPDATA%\Programs\dj thermo`. **Anyone who uses this computer** asks for admin rights. You can also choose another folder.

The installer adds dj thermo to the Start menu and the desktop, and to Explorer:

| Where | What you see |
|---|---|
| Right-click a JPEG | **Open with → dj thermo**. Your default image viewer is left alone |
| Right-click a folder, the inside of a folder, or a drive such as the drone's SD card | **Open in dj thermo**. On Windows 11, it's under **Show more options** |
| Right-click dj thermo on the taskbar | The photos and folders you opened recently |

## Upgrading

Run the new installer over the old version. Close dj thermo first. Nothing needs migrating, because the app saves no settings. The [changelog](../CHANGELOG.md) says what changed.

On macOS, a new version's installer needs **Open Anyway** once more.

## Removing it

- **macOS:** quit dj thermo and drag it from Applications to the Trash. To remove the command as well, run `sudo rm /usr/local/bin/dj-thermo`.
- **Windows:** open **Settings → Apps → Installed apps**, find **dj thermo**, and choose **Uninstall**. This also removes its Explorer entries and the command.

## Building it yourself

[Contributing](../CONTRIBUTING.md#working-on-the-code) shows how to run it from a checkout and build the installer for your own OS.
