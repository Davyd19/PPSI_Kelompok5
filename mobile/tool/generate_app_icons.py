"""Generate Android/iOS launcher assets from assets/images/logo.png.

Run: python tool/generate_app_icons.py (requires Pillow).
The source logo is preserved. Android adaptive assets keep the logo in the safe
center; iOS assets are opaque, with corners left for the OS to mask.
"""
from pathlib import Path
import json
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'assets/images/logo.png'

def icon(source, size, fraction, transparent=False):
    canvas = Image.new('RGBA', (size, size), (255, 255, 255, 0 if transparent else 255))
    fitted = ImageOps.contain(source, (round(size * fraction), round(size * fraction)), Image.Resampling.LANCZOS)
    canvas.alpha_composite(fitted, ((size - fitted.width) // 2, (size - fitted.height) // 2))
    return canvas if transparent else canvas.convert('RGB')

def main():
    with Image.open(SOURCE) as original:
        source = original.convert('RGBA')
    res = ROOT / 'android/app/src/main/res'
    for density, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
        folder = res / ('mipmap-' + density)
        folder.mkdir(parents=True, exist_ok=True)
        icon(source, size, .84).save(folder / 'ic_launcher.png')
        # Adaptive layer is 108dp; only its central 66dp is guaranteed visible.
        icon(source, round(size * 108 / 48), .60, transparent=True).save(folder / 'ic_launcher_foreground.png')
    adaptive = res / 'mipmap-anydpi-v26'
    adaptive.mkdir(exist_ok=True)
    (adaptive / 'ic_launcher.xml').write_text('''<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
''', encoding='utf-8')
    (res / 'values/launcher_icon_background.xml').write_text('''<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FFFFFF</color>
</resources>
''', encoding='utf-8')
    ios = ROOT / 'ios/Runner/Assets.xcassets/AppIcon.appiconset'
    catalog = json.loads((ios / 'Contents.json').read_text(encoding='utf-8'))
    written = set()
    for entry in catalog['images']:
        name = entry.get('filename')
        if not name or name in written:
            continue
        size = round(float(entry['size'].split('x')[0]) * float(entry['scale'].removesuffix('x')))
        icon(source, size, .84).save(ios / name)
        written.add(name)
    print(f'Generated Android legacy/adaptive icons and {len(written)} iOS icons.')

if __name__ == '__main__':
    main()
