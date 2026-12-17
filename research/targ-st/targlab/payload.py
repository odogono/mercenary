"""Write an updated Targ document and its Data Payload manifest entry."""
import hashlib
import json
from pathlib import Path


def _encode(document: dict) -> bytes:
    return (json.dumps(document, separators=(',', ':'), sort_keys=True) + '\n').encode()


def write_document(path: Path, document: dict, counts: dict | None = None) -> tuple[Path, Path]:
    manifest_path = path.with_name('manifest.json')
    manifest = json.loads(manifest_path.read_text())
    entry = next((item for item in manifest['files'] if item['path'] == path.name), None)
    if entry is None:
        raise ValueError(f'manifest.json has no entry for {path.name}')
    if counts:
        manifest['counts'].update(counts)
    data = _encode(document)
    entry.update(sha256=hashlib.sha256(data).hexdigest(), size=len(data))
    path.write_bytes(data)
    manifest_path.write_bytes(_encode(manifest))
    return path, manifest_path
