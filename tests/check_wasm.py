"""Run from the repository root after ./build-wasm.sh."""
from pathlib import Path
from shutil import copytree
from subprocess import CompletedProcess, run
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
NARA = ROOT / "nara"


def execute(root: Path, name: str, *args: str, data: bytes = b"") -> CompletedProcess[bytes]:
    return run(
        ["wasmtime", "run", "--dir=.", str(root / "nara.wasm"), name, *args],
        cwd=root, input=data, capture_output=True, timeout=30
    )


def check(root: Path, source: Path) -> None:
    name = source.relative_to(NARA) if source.parent.name == "shared" else Path(source.name)
    (root / name).write_bytes(source.read_bytes())
    result = execute(root, str(name))
    error = source.with_suffix(".err")
    output = source.with_suffix(".txt")
    if error.exists():
        expected = source.name.encode() + b":" + error.read_bytes()
        assert result.returncode == 1 and result.stderr == expected, result
        assert result.stdout == (output.read_bytes() if output.exists() else b""), result
    else:
        assert result.returncode == 0 and not result.stderr, result
        assert result.stdout == output.read_bytes(), result


def main() -> None:
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        copytree(ROOT / "public/nara", root, dirs_exist_ok=True)
        copytree(NARA / "tests/shared/includes", root / "tests/shared/includes")
        copytree(NARA / "examples", root / "examples")
        count = 0
        for group in ("shared", "errors/lexer", "errors/parser", "errors/typecheck", "errors/runtime"):
            sources = sorted((NARA / "tests" / group).glob("*.nara"))
            assert sources, group
            for source in sources:
                check(root, source)
                count += 1

        (root / "io.nara").write_text(
            'include "stdio.nara"\nargc println\ngetchar print\n"err" eprints\n7 exit\n'
        )
        result = execute(root, "io.nara", "two words", data=b"Z")
        assert (result.returncode, result.stdout, result.stderr) == (7, b"2\nZ", b"err"), result
        print(f"Nara passed {count} repository fixtures and the WASI I/O test.")


if __name__ == "__main__":
    main()
