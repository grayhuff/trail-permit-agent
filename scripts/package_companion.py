"""Package the Chrome companion with repeatable timestamps and paths."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
with ZipFile(root / 'dist' / 'trail-permit-companion.zip', 'w') as bundle:
    for name in ['manifest.json', 'bridge.js', 'worker.js', 'policy.js', 'official.js']:
        info = ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        bundle.writestr(info, (root / 'companion' / name).read_bytes())
