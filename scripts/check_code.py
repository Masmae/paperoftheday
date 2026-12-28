"""Runs every code block of every published lesson and reference topic against a small pinned fixture,
and records the result in the file (GitHub Actions only; see .github/workflows/lessons.yml).

A block is { "type": "code", "language": "python", "fixture": "toy" | "tiny-adata" | "pbmc3k", "source": ... }.
The fixture's setup runs first (below), then the source, in a fresh interpreter with a time limit.
On success the block's expectedOutput becomes what actually printed, and verified = { ok: true, ... };
on failure verified = { ok: false, error }. The app shows only blocks that ran (verified.ok).
Blocks already verified against the same source and fixture are skipped.

  python scripts/check_code.py [files...]      default: data/lessons/*.json and data/reference/*.json
"""
import datetime
import hashlib
import json
import platform
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = {
    # numpy only, seeded.
    "toy": "import numpy as np\nrng = np.random.default_rng(0)\n",
    # A synthetic AnnData: 300 cells x 100 genes of negative binomial counts, 6 donors in 2 conditions and 2 batches.
    "tiny-adata": """
import numpy as np, anndata as ad, pandas as pd
rng = np.random.default_rng(0)
_n, _g = 300, 100
_mu = np.clip(rng.lognormal(0, 1.2, _g), .05, 40)
_size = rng.lognormal(0, .35, _n)
_lam = rng.gamma(5.0, np.outer(_size, _mu) / 5.0)
_X = rng.poisson(_lam).astype(np.float32)
adata = ad.AnnData(_X, obs=pd.DataFrame({
    "donor": [f"d{i % 6}" for i in range(_n)],
    "condition": ["disease" if i % 6 < 3 else "control" for i in range(_n)],
    "batch": ["b1" if i % 2 else "b0" for i in range(_n)],
    "cell_type": rng.choice(["T", "B", "Mono"], _n),
}, index=[f"cell{i}" for i in range(_n)]), var=pd.DataFrame(index=[f"gene{j}" for j in range(_g)]))
adata.obs = adata.obs.astype({"donor": "category", "condition": "category", "batch": "category", "cell_type": "category"})
""",
    # The real PBMC 3k raw counts (downloaded once by scanpy and cached).
    "pbmc3k": "import scanpy as sc\nadata = sc.datasets.pbmc3k()\nadata.var_names_make_unique()\n",
}
TIMEOUT = 180


def digest(block):
    return hashlib.sha256((block.get("fixture", "toy") + "\n" + block["source"]).encode()).hexdigest()[:16]


def versions():
    out = {"python": platform.python_version()}
    for mod in ["numpy", "scipy", "pandas", "anndata", "scanpy", "sklearn"]:
        try:
            out[mod] = __import__(mod).__version__
        except Exception:
            pass
    return out


def run(block):
    fixture = block.get("fixture", "toy")
    if fixture not in FIXTURES:
        return {"ok": False, "error": f"unknown fixture {fixture}"}
    code = FIXTURES[fixture] + "\n" + block["source"]
    try:
        p = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=TIMEOUT, cwd="/tmp")
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"timed out after {TIMEOUT}s"}
    if p.returncode != 0:
        return {"ok": False, "error": (p.stderr.strip().splitlines() or ["error"])[-1][:300]}
    return {"ok": True, "stdout": p.stdout.strip()[:2000]}


def main(paths):
    vers = versions()
    now = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()
    ran = failed = 0
    for path in paths:
        doc = json.loads(path.read_text())
        changed = False
        for block in doc.get("blocks", []):
            if block.get("type") != "code" or block.get("language", "python") != "python":
                continue
            d = digest(block)
            if block.get("verified", {}).get("digest") == d:
                continue
            r = run(block)
            ran += 1
            if r["ok"]:
                model_said = block.get("expectedOutput")
                block["expectedOutput"] = r["stdout"]
                block["verified"] = {"ok": True, "digest": d, "at": now, "fixture": block.get("fixture", "toy"), "versions": vers,
                                     "matchedWriter": (model_said or "").strip() == r["stdout"]}
            else:
                failed += 1
                block["verified"] = {"ok": False, "digest": d, "at": now, "error": r["error"]}
                print(f"::warning title=Code block failed::{path.name}: {r['error']}")
            changed = True
        if changed:
            path.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    print(f"code blocks: {ran} run, {failed} failed")


if __name__ == "__main__":
    files = [Path(a) for a in sys.argv[1:]] or sorted((ROOT / "data/lessons").glob("u*.json")) + sorted((ROOT / "data/reference").glob("ref-*.json"))
    main(files)
