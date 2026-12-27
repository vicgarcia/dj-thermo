# Install

Download the latest version from [Releases](https://github.com/vicgarcia/dj-thermo/releases):

| You have | Download |
|---|---|
| A Mac with Apple silicon (M1 or later) | `dj-thermo-<version>-arm64.dmg` |
| A Windows 10 or 11 PC | `dj-thermo-<version>-x64-setup.exe` |

Each is about 300 MB, most of it the Segment Anything model, so **Auto** works without a connection.

## macOS

1. Open the dmg and drag **dj thermo** to **Applications**.
2. Open dj thermo from Applications. macOS blocks it the first time, because the app isn't notarized by Apple.
3. Open **System Settings → Privacy & Security**, scroll to the message about dj thermo, and click **Open Anyway**. Confirm, and it opens. You only do this once per version.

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

Install the new version over the old one: drag it to Applications and replace the old copy on macOS, or run the new installer on Windows. Close dj thermo first. Nothing needs migrating, because the app saves no settings. The [changelog](../CHANGELOG.md) says what changed.

On macOS, a new version needs **Open Anyway** once more.

## Removing it

- **macOS:** quit dj thermo and drag it from Applications to the Trash.
- **Windows:** open **Settings → Apps → Installed apps**, find **dj thermo**, and choose **Uninstall**. This also removes its Explorer entries.

## Building it yourself

[Contributing](../CONTRIBUTING.md#working-on-the-code) shows how to run it from a checkout and build the installer for your own OS.
