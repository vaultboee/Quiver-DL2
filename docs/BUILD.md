# Building Quiver

If you just want to play, get the [player ZIP](https://github.com/vaultboee/Quiver-DL2/releases/tag/v8.11-beta). The GitHub source archives contain the generator and tests.

## Requirements

- A local Steam installation of Dying Light 2 for Windows with matching 1.31.0 UI files.
- Python 3.10+ and Node.js 22+ on PATH. The release was built using Python 3.12 and Node.js 26. No package install is needed.

From the repository root, run the following command with the actual path to your copy of the game.

```powershell
python build.py "D:\SteamLibrary\steamapps\common\Dying Light 2\ph\source\data0.pak"
```

The script reads three files from your local archive into a temporary directory, runs the patch generator and simulator, and writes **dist/data2.pak** only if validation passes. It leaves the game directory untouched.

## How it works

- [build.py](../build.py) stages the input files, runs both Node.js scripts and packages the result.
- [src/build.cjs](../src/build.cjs) checks the original file hashes, adds keyboard bindings and generates the HUD action graph. It retains the original serialized GUI tokens where possible because some stock nodes contain duplicate keys.
- [src/test.cjs](../src/test.cjs) exercises the generated graph with simulated input and inventory events. These tests cover selection timing, missing ammo, delayed HUD updates, movement interruptions and cancellation. Rendering, controller responses and network behavior still need in-game testing.

If an input hash differs, check your game version before updating the patch. Keep original game files and generated local output out of source control.

## Проверка сборки

Передай скрипту путь к оригинальному `data0.pak` из своей установки игры. Сценарий проверит исходные файлы и запустит тесты. Готовый мод появится в `dist/data2.pak`. Скрипт не устанавливает его в игру автоматически. При несовпадении контрольных сумм проверь версию игры.
