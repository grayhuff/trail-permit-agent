"""Bundle the standalone Chrome extension and its shared trip-planning modules."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
sources = {p.name: p for p in (root / 'companion').iterdir() if p.is_file()}
for name in ['browser-task.js', 'catalog.js', 'engine.js', 'intent.js', 'runner.js']:
    sources['shared/' + name] = root / 'dist' / name

with ZipFile(root / 'dist' / 'trail-permit-companion.zip', 'w') as bundle:
    for name, path in sorted(sources.items()):
        info = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        bundle.writestr(info, path.read_bytes())
