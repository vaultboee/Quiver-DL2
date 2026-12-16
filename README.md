![Quiver — Arrow Wheel](assets/quiver.png)

# Quiver for Dying Light 2

**[Download Quiver 8.11 beta](https://github.com/vaultboee/Quiver-DL2/releases/download/v8.11-beta/Quiver-8.11-beta.zip)** · [Русская инструкция](README.ru.md) · [Build from source](docs/BUILD.md)

Equip a bow, hold **4**, point at an arrow type and release **4**. You can keep running. The camera stays still while the wheel is open, and the world stays in focus. The regular weapon wheel on **3** remains available.

<p align="center">
  <img src="assets/quiver-preview.gif" width="512" alt="The Quiver wheel in Dying Light 2 highlights different arrow types and shows the remaining count for each one.">
</p>

Quiver is an unofficial PC mod for Dying Light 2. Built with the Windows Steam version **1.31.0** for keyboard and mouse. The player download contains a single `.pak` and English and Russian instructions. No loader or background app is required.

## Install

1. Close the game. Download **Quiver-8.11-beta.zip** from [Releases](https://github.com/vaultboee/Quiver-DL2/releases/tag/v8.11-beta) and extract it to a temporary folder.
2. In Steam, right-click Dying Light 2 and select **Manage → Browse local files**. Open `ph\source`.
3. Copy `data2.pak` into that folder. If the name is taken by another mod, rename Quiver to a free number from `data3.pak` through `data7.pak` before copying. Leave `data0.pak` and `data1.pak` untouched.
4. Load your campaign, equip a bow and hold the top-row **4** key.

To update, move your old Quiver file outside the game folder, then install the new one under the same name. To uninstall, close the game and remove only the file you installed.

## Co-op

Co-op worked in a session where **every player had Quiver installed**. Use the same release on each PC to match that setup. Mixed groups and public matchmaking are untested. The game may display a modified data warning at startup. Quiver leaves that check and warning in place.

## Controls

| Input | Result |
| --- | --- |
| Hold **4** with a bow equipped | Opens the wheel and cancels an active draw |
| Move the mouse or scroll | Highlights a sector |
| Release **4** | Selects the highlighted type if available |
| Tap **4** | Leaves the arrow unchanged |
| **Esc** | Cancels selection |
| **NumPad 1–7** / top-row **5** while open | Selects a sector directly / highlights Exploding Arrows |

Starting at the top and moving clockwise, the seven slots are Standard, Shock, Exploding, Lacerating, Toxic, Infected and Fire. The **white arc** shows the highlighted type. The **yellow marker** shows the equipped type. Empty slots stay visible. The center shows the count and the standard capacity of 60.

## Troubleshooting

- **A dash instead of a count** means the game has yet to report your stock. Hold **3**, hover over the bow until the arrows appear and close the regular wheel.
- **A switch takes a moment** when the game temporarily blocks a change. Quiver can wait up to 1.65 seconds after release to start the switch or retry once. Starting a new draw, changing weapons or pressing **Esc**, **3** or **4** cancels the wait.
- **Holding the mouse button** during selection blocks a new draw. Release it and press again after the switch.
- **Another UI or controls mod stops working** if both mods replace the same file. A higher-numbered archive can take priority, but renaming files does not merge edits. Check the three paths below.

```text
gui/hud_pc/quick_select_group_pc.gui
gui/hud_pc/quick_select_wheel_pc.gui
scripts/inputs/inputs_gui.scr
```

[Report an issue](https://github.com/vaultboee/Quiver-DL2/issues) with your game version, starting arrow, selected arrow, actual result and whether you were moving or in co-op.
