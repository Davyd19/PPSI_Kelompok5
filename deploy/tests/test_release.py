"""Uji skrip EC2 dengan repo dan perintah palsu; tidak menghubungi AWS/GitHub."""

from __future__ import annotations

import os
import shutil
import stat
import subprocess
import tempfile
import time
from pathlib import Path


HERE = Path(__file__).resolve().parent
BASH = Path(r"C:\Program Files\Git\bin\bash.exe") if os.name == "nt" else Path("/bin/bash")
SCRIPT = HERE.parent / "release-ec2.sh"


def run(*args: str, cwd: Path | None = None) -> str:
    result = subprocess.run(args, cwd=cwd, text=True, capture_output=True, check=True)
    return result.stdout.strip()


def unix(path: Path) -> str:
    resolved = path.resolve().as_posix()
    return "/" + resolved[0].lower() + resolved[2:] if os.name == "nt" else resolved


def write(path: Path, value: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value, encoding="utf-8")


def scenario(root: Path, kind: str) -> None:
    source, remote, server, mocks = (root / name for name in ("source", "remote.git", "server", "mocks"))
    source.mkdir()
    run("git", "init", "-b", "main", str(source))
    run("git", "config", "user.email", "qa@example.invalid", cwd=source)
    run("git", "config", "user.name", "QA", cwd=source)
    write(source / "backend" / "package.json", '{"scripts":{"db:check":"true"}}')
    write(source / "frontend_web" / "package.json", '{"scripts":{"lint":"true","build":"true"}}')
    write(source / "frontend_web" / "index.html", "old source")
    write(source / ".gitignore", "**/.env\n**/.env.production\n**/node_modules/\n**/dist/\n")
    run("git", "add", "-A", cwd=source)
    run("git", "commit", "-m", "baseline", cwd=source)
    old = run("git", "rev-parse", "HEAD", cwd=source)
    run("git", "clone", "--bare", str(source), str(remote))
    run("git", "clone", str(remote), str(server))
    write(server / "backend" / ".env", "NODE_ENV=production\n")
    write(server / "frontend_web" / ".env.production", "VITE_API_BASE_URL=/api/v1\n")
    write(server / "frontend_web" / "dist" / "index.html", "old build")
    write(server / "backend" / "node_modules" / "marker", "old modules")

    if kind == "mobile":
        write(source / "mobile" / "version.txt", "2")
    elif kind == "test_only":
        write(source / "backend" / "tests" / "ci.js", "updated test")
    elif kind in ("web", "ci_fail", "health_fail"):
        write(source / "frontend_web" / "index.html", "new source")
    elif kind in ("backend", "backend_fail"):
        write(source / "backend" / "src" / "version.txt", "new backend")
    elif kind == "migration":
        write(source / "backend" / "database" / "migrations" / "new.js", "new migration")
    run("git", "add", "-A", cwd=source)
    run("git", "commit", "-m", kind, cwd=source)
    new = run("git", "rev-parse", "HEAD", cwd=source)
    run("git", "push", str(remote), "main", cwd=source)

    mocks.mkdir()
    write(mocks / "sudo", "#!/usr/bin/env bash\nexit 0\n")
    write(mocks / "npm", """#!/usr/bin/env bash
set -e
if [[ "$1" == ci ]]; then mkdir -p node_modules; printf 'new modules' > node_modules/marker; fi
if [[ "$1" == run && "$2" == build ]]; then
  mkdir -p dist
  printf 'new build' > dist/index.html
fi
exit 0
""")
    write(mocks / "curl", """#!/usr/bin/env bash
url="${*: -1}"
if [[ "$url" == *api.github.com* ]]; then
  printf '{"workflow_runs":[{"head_sha":"%s","status":"completed","conclusion":"%s"}]}' "$MOCK_SHA" "$MOCK_CI"
elif [[ "$url" == *127.0.0.1:3000* ]]; then
  if [[ "$MOCK_FAIL_HEALTH" == 1 && $(git -C "$MOCK_APP" rev-parse HEAD) == "$MOCK_SHA" ]]; then
    exit 22
  fi
  printf '{"data":{"status":"ok","database":"connected"}}'
fi
exit 0
""")
    for path in mocks.iterdir():
        path.chmod(0o755)

    text = SCRIPT.read_text(encoding="utf-8")
    text = text.replace("APP_DIR=/srv/sim-kesiswaan", f"APP_DIR={unix(server)!r}")
    text = text.replace(
        "[[ $(id -un) == ubuntu ]] || die 'Jalankan sebagai pengguna ubuntu, tanpa sudo di depan perintah.'",
        "true # only in isolated test copy",
    )
    text = text.replace(
        '[[ $(git -C "$APP_DIR" remote get-url origin) == "https://github.com/$REPO.git" ]] ||\n'
        "  die 'Remote origin tidak sesuai repositori yang diharapkan.'",
        "true # only in isolated test copy",
    )
    text = text.replace("for attempt in {1..15}", "for attempt in {1..2}")
    text = text.replace("sleep 2", "sleep 0")
    test_script = root / "run.sh"
    write(test_script, text)
    test_script.chmod(0o755)

    commands = f"export PATH='{unix(mocks)}':$PATH; bash '{unix(test_script)}'"
    env = os.environ.copy()
    env.update(
        MOCK_SHA=new,
        MOCK_CI="failure" if kind == "ci_fail" else "success",
        MOCK_FAIL_HEALTH="1" if kind in ("health_fail", "backend_fail") else "0",
        MOCK_APP=unix(server),
    )
    result = subprocess.run((str(BASH), "-c", commands), text=True, capture_output=True, env=env)
    current = run("git", "rev-parse", "HEAD", cwd=server)
    dist = (server / "frontend_web" / "dist" / "index.html").read_text(encoding="utf-8")
    if kind == "web":
        assert result.returncode == 0 and current == new and dist == "new build", result.stderr
        assert list((server / "frontend_web").glob("dist-prev-*"))
    elif kind == "backend":
        assert result.returncode == 0 and current == new and dist == "old build", result.stderr
        assert (server / "backend" / "node_modules" / "marker").read_text() == "new modules"
        assert list((server / "backend").glob("node_modules-prev-*"))
    elif kind in ("mobile", "test_only"):
        assert result.returncode == 0 and current == old and dist == "old build", result.stderr
    else:
        assert result.returncode != 0 and current == old and dist == "old build", result.stderr
        if kind == "backend_fail":
            assert (server / "backend" / "node_modules" / "marker").read_text() == "old modules"
    print(f"{kind}: OK (exit={result.returncode}, sha={current[:7]})")


def main() -> None:
    base = Path(tempfile.mkdtemp(prefix="release-test-", dir=HERE))
    try:
        for kind in ("mobile", "test_only", "web", "backend", "ci_fail", "migration", "health_fail", "backend_fail"):
            folder = base / kind
            folder.mkdir()
            scenario(folder, kind)
    finally:
        if base.resolve().is_relative_to(HERE.resolve()):
            def writable_then_retry(func, path, _error):
                os.chmod(path, stat.S_IWRITE)
                func(path)

            for attempt in range(20):
                try:
                    shutil.rmtree(base, onexc=writable_then_retry)
                    break
                except PermissionError:
                    if attempt == 19:
                        raise
                    time.sleep(0.5)


if __name__ == "__main__":
    main()
