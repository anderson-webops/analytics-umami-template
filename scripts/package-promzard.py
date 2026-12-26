"""Reproduce the build-only PromZard repair from the exact npm distribution."""

import argparse
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile


ROOT = Path(__file__).resolve().parents[1] / "build-toolchain"
SOURCE = ROOT / "compat/upstream/promzard-4.0.0.tgz"
TARGET = ROOT / "vendor/promzard-4.0.0-webops.1.tgz"
INTEGRITY = "sha512-zqf38XGznB+ECFHQPGt0RNQCh0YF+r5iac0EZloSQlEWDxt0vCS39PEtUShBJOZU0tcJ+USPvmnyGo+3CEFwcQ=="
MEMBERS = {"package/LICENSE", "package/README.md", "package/lib/index.js", "package/package.json"}

# Keep code and context separate. The VM receives one validated identifier per argument.
COMPILE = r"""    const names = Object.keys(this.#ctx)
    if (!names.every(name => /^[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u.test(name))) {
      throw new TypeError('PromZard context keys must be JavaScript identifiers')
    }
    const body = compileFunction(String(files[this.#file]), names, { filename: this.#file })
    body.apply(this.#ctx, names.map(name => this.#ctx[name]))
"""


def transform(name, data):
    if name == "package/package.json":
        manifest = json.loads(data)
        if (manifest["name"], manifest["version"]) != ("promzard", "4.0.0"):
            raise ValueError("Unexpected PromZard input")
        manifest.update(version="4.0.0-webops.1", private=True)
        return (json.dumps(manifest, indent=2) + "\n").encode()
    if name == "package/lib/index.js":
        source = data.decode()
        start = source.index("    const body = ")
        end = source.index("    this.#ctx.res = mod.exports", start)
        source = (source[:start] + COMPILE + source[end:]).replace(
            "const { runInThisContext }", "const { compileFunction }"
        )
        if "runInThisContext" in source:
            raise ValueError("Unexpected VM call")
        return source.encode()
    return data


def rebuild():
    original = SOURCE.read_bytes()
    if "sha512-" + base64.b64encode(hashlib.sha512(original).digest()).decode() != INTEGRITY:
        raise ValueError("PromZard registry integrity mismatch")
    output = io.BytesIO()
    with tarfile.open(fileobj=io.BytesIO(original), mode="r:gz") as upstream:
        names = upstream.getnames()
        if set(names) != MEMBERS or len(names) != len(MEMBERS):
            raise ValueError("Unexpected PromZard file set")
        with gzip.GzipFile(fileobj=output, mode="wb", filename="", mtime=0, compresslevel=6) as stream:
            with tarfile.open(fileobj=stream, mode="w|") as archive:
                for member in upstream:
                    if not member.isfile() or member.mode != 0o644:
                        raise ValueError("Unexpected PromZard entry type or mode")
                    data = transform(member.name, upstream.extractfile(member).read())
                    entry = tarfile.TarInfo(member.name)
                    entry.size = len(data)
                    archive.addfile(entry, io.BytesIO(data))
    return output.getvalue()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    archive_bytes = rebuild()
    if parser.parse_args().check:
        if archive_bytes != TARGET.read_bytes():
            raise ValueError("PromZard archive does not match the reviewed fix")
    else:
        TARGET.write_bytes(archive_bytes)
    print("Verified PromZard build artifact", hashlib.sha256(archive_bytes).hexdigest())
