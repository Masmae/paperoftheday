"""Small, static, verified outputs for lessons (data/datasets/*.json), computed once and reproducibly.

Runs on GitHub Actions (.github/workflows/lessons.yml, "datasets" input), never on a phone:
  pip install -r scripts/datasets/requirements.txt && python scripts/datasets/build.py

- pbmc3k.json: 10x Genomics "3k PBMCs from a healthy donor" (Zheng et al. 2017), loaded with
  scanpy.datasets.pbmc3k() for raw counts and scanpy.datasets.pbmc3k_processed() for the cell-type
  labels of the scanpy tutorial. Library sizes, mean–variance under three representations,
  observed versus sampling-expected zeros, a pair of same-type cells, and state programs by type.
- simulations.json: seeded simulations (numpy default_rng) where a lesson needs a ground truth that
  no public dataset provides: pseudoreplication, donor shortcuts, integration of a confounded
  design, and the noise ceiling of a predictor scored against sparse counts.

Every number a lesson shows from these files is computed here; the lesson writer only quotes them.
"""
import datetime
import json
import platform
import sys
from pathlib import Path

import numpy as np
import scipy
import scipy.sparse as sp
from scipy import stats

OUT = Path(__file__).resolve().parents[2] / "data" / "datasets"
NOW = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat()


def sig(x, n=4):
    """Rounds to n significant figures (keeps the files small and diff-stable)."""
    if isinstance(x, (list, tuple, np.ndarray)):
        return [sig(v, n) for v in x]
    x = float(x)
    if not np.isfinite(x):
        return None
    if abs(x) < 1e-12:
        return 0.0
    return float(f"{x:.{n}g}")


def versions(**extra):
    v = {"python": platform.python_version(), "numpy": np.__version__, "scipy": scipy.__version__}
    v.update(extra)
    return v


def dense_col(X, j):
    return np.asarray(X[:, j].todense()).ravel() if sp.issparse(X) else np.asarray(X[:, j]).ravel()


# ---------------------------------------------------------------- PBMC 3k

def pbmc3k():
    import anndata
    import scanpy as sc

    raw = sc.datasets.pbmc3k()
    raw.var_names_make_unique()
    proc = sc.datasets.pbmc3k_processed()
    cells = raw.obs_names.intersection(proc.obs_names)
    raw = raw[cells].copy()
    types = proc.obs.loc[cells, "louvain"].astype(str).to_numpy()
    X = sp.csr_matrix(raw.X).astype(np.float64)
    genes = np.asarray(raw.var_names)
    gi = {g: i for i, g in enumerate(genes)}
    lib = np.asarray(X.sum(1)).ravel()
    n_cells = X.shape[0]

    # Library sizes: a histogram, quantiles, and the median by cell type.
    edges = np.linspace(0, np.ceil(lib.max() / 500) * 500, 31)
    hist, _ = np.histogram(lib, bins=edges)
    type_names = sorted(set(types), key=lambda t: -np.sum(types == t))
    libsize = {
        "n": int(n_cells), "min": int(lib.min()), "max": int(lib.max()),
        "median": sig(np.median(lib)), "q10": sig(np.quantile(lib, .1)), "q90": sig(np.quantile(lib, .9)),
        "foldRange90": sig(np.quantile(lib, .9) / np.quantile(lib, .1), 3),
        "edges": sig(edges), "counts": hist.tolist(),
        "byType": [{"type": t, "cells": int(np.sum(types == t)), "median": sig(np.median(lib[types == t]))} for t in type_names],
    }

    # Mean–variance: raw counts, counts per 10,000 (CP10k), and log1p(CP10k), for ~300 genes spread over expression.
    norm = sp.diags(1e4 / lib) @ X
    lognorm = norm.copy()
    lognorm.data = np.log1p(lognorm.data)

    def moments(M):
        mean = np.asarray(M.mean(0)).ravel()
        sq = np.asarray(M.multiply(M).mean(0)).ravel()
        return mean, sq - mean ** 2

    m_raw, v_raw = moments(X)
    m_norm, v_norm = moments(norm)
    m_log, v_log = moments(lognorm)
    expressed = np.where(m_raw > 0)[0]
    order = expressed[np.argsort(m_raw[expressed])]
    pick = order[np.unique(np.linspace(0, len(order) - 1, 300).astype(int))]
    markers = [g for g in ["LYZ", "S100A9", "CD14", "FCGR3A", "MS4A1", "CD79A", "CD3E", "CD8A", "IL7R", "NKG7", "GNLY", "PPBP", "FCER1A", "ACTB", "MALAT1"] if g in gi]
    sel = sorted(set(pick.tolist()) | {gi[g] for g in markers})
    meanvar = {
        "genes": genes[sel].tolist(),
        "views": {
            "raw": {"label": "Raw UMI counts", "mean": sig(m_raw[sel]), "var": sig(v_raw[sel])},
            "cp10k": {"label": "Counts per 10,000", "mean": sig(m_norm[sel]), "var": sig(v_norm[sel])},
            "log1p": {"label": "log(1 + counts per 10,000)", "mean": sig(m_log[sel]), "var": sig(v_log[sel])},
        },
        "poissonLine": "variance = mean (raw view only)",
        # Slope of log variance on log mean, for genes with mean > 0.01 (a summary a lesson can quote).
        "slopes": {k: sig(np.polyfit(np.log10(m[m_raw > .01]), np.log10(np.maximum(v[m_raw > .01], 1e-12)), 1)[0], 3)
                   for k, (m, v) in {"raw": (m_raw, v_raw), "cp10k": (m_norm, v_norm), "log1p": (m_log, v_log)}.items()},
    }

    # Zeros: observed fraction of zero counts versus the fraction expected from Poisson sampling alone,
    # given each cell's library size: E[zero fraction] = mean_i exp(-p_g * N_i), p_g = gene share of all counts.
    def zero_table(mask, idx):
        Xs, ls = X[mask], lib[mask]
        tot = np.asarray(Xs.sum(0)).ravel()
        p = tot / ls.sum()
        obs = (mask.sum() - np.asarray((Xs > 0).sum(0)).ravel()) / mask.sum()
        exp = np.array([np.mean(np.exp(-p[j] * ls)) for j in idx])
        return obs[idx], exp, tot[idx] / mask.sum()

    mono = types == "CD14+ Monocytes" if "CD14+ Monocytes" in set(types) else types == type_names[0]
    zsel = pick[::2]
    obs, exp, mean = zero_table(mono, zsel)
    zeros = {
        "population": "CD14+ Monocytes" if mono.any() else type_names[0], "cells": int(mono.sum()),
        "genes": genes[zsel].tolist(), "mean": sig(mean), "observed": sig(obs, 3), "poissonExpected": sig(exp, 3),
        "markersInOwnType": [],
    }
    own = {"CD8A": "CD8 T cells", "MS4A1": "B cells", "CD14": "CD14+ Monocytes", "FCGR3A": "FCGR3A+ Monocytes", "NKG7": "NK cells",
           "GNLY": "NK cells", "IL7R": "CD4 T cells", "PPBP": "Megakaryocytes", "FCER1A": "Dendritic cells", "LYZ": "CD14+ Monocytes"}
    for g, t in own.items():
        if g not in gi or t not in set(types):
            continue
        m = types == t
        o, e, mu = zero_table(m, [gi[g]])
        zeros["markersInOwnType"].append({"gene": g, "type": t, "cells": int(m.sum()), "meanUMI": sig(mu[0], 3),
                                          "observedZero": sig(o[0], 3), "poissonExpectedZero": sig(e[0], 3),
                                          "medianLibrary": sig(np.median(lib[m]))})

    # A pair of cells of the same type: one with a small library, one with a large one.
    mono_idx = np.where(mono)[0]
    ml = lib[mono_idx]
    a = mono_idx[np.argmin(np.abs(ml - np.quantile(ml, .1)))]
    b = mono_idx[np.argmin(np.abs(ml - np.quantile(ml, .9)))]
    pair_genes = [g for g in ["LYZ", "S100A9", "CD14", "FTL", "TMSB4X", "B2M"] if g in gi]
    for g in ["ACTB", "MALAT1", "B2M"]:   # a sanity line in the log: column index, total counts, cells detected
        if g in gi:
            col = dense_col(X, gi[g])
            print(f"check {g}: column {gi[g]}, total {int(col.sum())}, detected in {int((col > 0).sum())} cells")
    ra, rb = np.asarray(X[a].todense()).ravel(), np.asarray(X[b].todense()).ravel()
    assert ra.sum() == lib[a] and rb.sum() == lib[b]
    pair = {"type": zeros["population"], "cells": [str(cells[a]), str(cells[b])], "library": [int(lib[a]), int(lib[b])],
            "genes": [{"gene": g, "counts": [int(ra[gi[g]]), int(rb[gi[g]])],
                       "cp10k": [sig(1e4 * ra[gi[g]] / lib[a], 3), sig(1e4 * rb[gi[g]] / lib[b], 3)]} for g in pair_genes]}

    # State programs across types: interferon-stimulated genes (ISGs), cell cycle, mitochondrial share.
    # Interferon-induced genes with low constitutive expression in monocytes (LY6E and IFITM3 are left out for that reason).
    isg = [g for g in ["ISG15", "IFI6", "IFIT1", "IFIT2", "IFIT3", "MX1", "IFI44L", "OAS1", "XAF1", "RSAD2"] if g in gi]
    isg_score = np.log1p(1e4 * np.asarray(X[:, [gi[g] for g in isg]].sum(1)).ravel() / lib)
    hi = np.quantile(isg_score, .9)
    cyc = [g for g in ["MKI67", "TOP2A", "TYMS", "STMN1", "TUBB"] if g in gi]
    mt = np.array([g.startswith("MT-") for g in genes])
    mt_frac = np.asarray(X[:, mt].sum(1)).ravel() / lib
    states = {"isgGenes": isg, "isgHighThreshold": sig(hi, 3), "cycleGenes": [g for g in ["MKI67", "TOP2A"] if g in gi], "byType": []}
    for t in type_names:
        m = types == t
        row = {"type": t, "cells": int(m.sum()), "isgHigh": sig(np.mean(isg_score[m] > hi), 3), "isgMedian": sig(np.median(isg_score[m]), 3),
               "cycling": sig(np.mean(np.asarray((X[m][:, [gi[g] for g in states["cycleGenes"]]] > 0).sum(1)).ravel() > 0), 3) if states["cycleGenes"] else None,
               "mitoMedian": sig(np.median(mt_frac[m]), 3)}
        states["byType"].append(row)
    # Within one type: does the ISG program track an identity marker? (Spearman, CD14+ monocytes)
    if "LYZ" in gi:
        lyz = np.log1p(1e4 * dense_col(X, gi["LYZ"]) / lib)
        rho = stats.spearmanr(isg_score[mono], lyz[mono]).statistic
        states["withinMonocytes"] = {"isgVsLYZ_spearman": sig(rho, 3), "isgHighShare": sig(np.mean(isg_score[mono] > hi), 3)}

    return {
        "id": "pbmc3k", "title": "3k PBMCs from a healthy donor (10x Genomics)",
        "provenance": {
            "source": "10x Genomics, 3k PBMCs from a Healthy Donor (Chromium v1, 2016); Zheng et al. 2017, Nat Commun 8:14049",
            "url": "https://scanpy.readthedocs.io/en/stable/api/generated/scanpy.datasets.pbmc3k.html",
            "access": "scanpy.datasets.pbmc3k() (raw counts) and scanpy.datasets.pbmc3k_processed() (cell-type labels from the scanpy clustering tutorial)",
            "subset": f"{n_cells} cells that have a label in pbmc3k_processed; all {X.shape[1]} genes",
            "preprocessing": "none for counts; CP10k = counts / library size x 10,000; log1p = natural log(1 + CP10k)",
            "script": "scripts/datasets/build.py", "generated": NOW,
            "versions": versions(scanpy=sc.__version__, anndata=anndata.__version__),
            "license": "10x Genomics public dataset (CC BY 4.0)",
        },
        "libsize": libsize, "meanvar": meanvar, "zeros": zeros, "pair": pair, "states": states,
    }


# ---------------------------------------------------------------- simulations

def nb(rng, mean, phi):
    """Negative binomial counts with mean `mean` and dispersion phi (variance = mean + phi * mean^2), as a gamma–Poisson mixture."""
    lam = rng.gamma(1 / phi, phi * mean) if phi > 0 else mean
    return rng.poisson(lam)


def pseudoreplication(rng):
    """3 vs 3 donors, 300 cells each, no condition effect at all: how many genes does each test call?"""
    G, D, C = 1000, 3, 300
    mu = np.clip(rng.lognormal(0, 1.5, G), .05, 50)
    out = {"design": f"{D} donors per group, {C} cells per donor, {G} genes, no true condition effect",
           "donorSd": .25, "dispersion": .2, "alpha": .05}
    cells, donors, group = [], [], []
    for g in range(2):
        for d in range(D):
            eff = rng.normal(0, .25, G)
            size = rng.lognormal(0, .3, C)
            cnt = nb(rng, np.outer(size, mu * np.exp(eff)), .2)
            cells.append(cnt)
            donors += [g * D + d] * C
            group += [g] * C
    Y = np.vstack(cells).astype(float)
    donors, group = np.array(donors), np.array(group)
    lib = Y.sum(1, keepdims=True)
    logn = np.log1p(1e4 * Y / lib)
    p_cell = stats.mannwhitneyu(logn[group == 0], logn[group == 1], axis=0).pvalue
    pb = np.vstack([Y[donors == d].sum(0) for d in range(2 * D)])
    logcpm = np.log2(1e6 * (pb + .5) / (pb.sum(1, keepdims=True) + 1))
    gp = np.array([0] * D + [1] * D)
    p_pb = stats.ttest_ind(logcpm[gp == 0], logcpm[gp == 1], axis=0, equal_var=False).pvalue
    out.update({
        "cellLevel": {"test": "Wilcoxon rank-sum on log(1 + CP10k), cells as observations", "n": int(len(group)),
                      "fractionP05": sig(np.mean(p_cell < .05), 3), "genesP05": int(np.sum(p_cell < .05)), "genesP1e6": int(np.sum(p_cell < 1e-6))},
        "pseudobulk": {"test": "Welch t-test on log2 CPM of per-donor sums, donors as observations", "n": int(2 * D),
                       "fractionP05": sig(np.mean(p_pb < .05), 3), "genesP05": int(np.sum(p_pb < .05)), "genesP1e6": int(np.sum(p_pb < 1e-6))},
    })
    return out


def donor_shortcut(rng):
    """12 donors (6 disease, 6 control). Cells carry a donor signature; disease adds nothing (null) or a real shift on 10 features."""
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import roc_auc_score
    D, C, F, H = 12, 300, 50, 6
    res = {"design": f"{D} donors ({H} disease, {H} control), {C} cells each, {F} features; donor shifts sd 0.5, cell noise sd 1; held-out-donor folds hold out one disease and one control donor"}
    for name, eff in [("null", 0.0), ("realEffect", 0.6)]:
        shifts = rng.normal(0, .5, (D, F))
        y_d = np.array([1] * H + [0] * H)
        X = np.vstack([rng.normal(0, 1, (C, F)) + shifts[d] + (eff * (np.arange(F) < 10) if y_d[d] else 0) for d in range(D)])
        y = np.repeat(y_d, C)
        g = np.repeat(np.arange(D), C)
        idx = rng.permutation(len(y))
        cut = int(.8 * len(y))
        tr, te = idx[:cut], idx[cut:]
        clf = LogisticRegression(max_iter=2000).fit(X[tr], y[tr])
        random_auc = roc_auc_score(y[te], clf.predict_proba(X[te])[:, 1])
        folds = []
        for k in range(H):
            held = [k, H + k]
            te_m = np.isin(g, held)
            clf = LogisticRegression(max_iter=2000).fit(X[~te_m], y[~te_m])
            folds.append(roc_auc_score(y[te_m], clf.predict_proba(X[te_m])[:, 1]))
        # Can the same features identify the donor? (8-way accuracy on a random cell split)
        clf = LogisticRegression(max_iter=3000).fit(X[tr], g[tr])
        donor_acc = float(np.mean(clf.predict(X[te]) == g[te]))
        res[name] = {"diseaseEffect": eff, "featuresAffected": 10 if eff else 0, "randomCellSplitAUROC": sig(random_auc, 3), "heldOutDonorAUROC": sig(np.mean(folds), 3),
                     "heldOutDonorFolds": sig(folds, 3), "donorIdentityAccuracy": sig(donor_acc, 3), "chanceDonorAccuracy": sig(1 / D, 3)}
    return res


def integration(rng):
    """Two batches; a condition shifts gene 1 by 1.0. A per-batch centering 'correction' in a balanced and a confounded design."""
    C, G, effect = 400, 20, 1.0
    res = {"design": f"2 batches x {C} cells, {G} genes; batch shift sd 1 per gene; condition effect {effect} on gene 1 (log scale)",
           "correction": "subtract each batch's mean from every gene (a caricature of linear batch correction such as ComBat's location step)"}
    batch_shift = rng.normal(0, 1, (2, G))
    for name, frac in [("balanced", (.5, .5)), ("confounded", (0.0, 1.0))]:
        X, cond, batch = [], [], []
        for b in range(2):
            c = (rng.random(C) < frac[b]).astype(int)
            Xb = rng.normal(0, 1, (C, G)) + batch_shift[b]
            Xb[:, 0] += effect * c
            X.append(Xb); cond.append(c); batch.append(np.full(C, b))
        X, cond, batch = np.vstack(X), np.concatenate(cond), np.concatenate(batch)
        before = X[cond == 1, 0].mean() - X[cond == 0, 0].mean()
        Xc = X.copy()
        for b in range(2):
            Xc[batch == b] -= Xc[batch == b].mean(0)
        after = Xc[cond == 1, 0].mean() - Xc[cond == 0, 0].mean()
        res[name] = {"diseaseShare": [sig(frac[0], 2), sig(frac[1], 2)], "effectBefore": sig(before, 3), "effectAfter": sig(after, 3),
                     "batchShiftGene1": sig(batch_shift[1, 0] - batch_shift[0, 0], 3)}
    return res


def noise_ceiling(rng):
    """A perfect predictor (it knows the true expression rate) scored by Spearman against Poisson counts at each location."""
    L = 5000
    rows = []
    for m in [.02, .05, .1, .2, .5, 1, 2, 5, 10, 20]:
        lam = m * rng.lognormal(0, .6, L)
        y = rng.poisson(lam)
        rows.append({"meanCount": m, "zeroFraction": sig(np.mean(y == 0), 3),
                     "spearman": sig(stats.spearmanr(lam, y).statistic, 3), "pearson": sig(stats.pearsonr(lam, y).statistic, 3)})
    # The same gene (mean 0.1 per bin) aggregated over k bins: larger areas, higher ceiling, coarser resolution.
    agg = []
    base = .1
    for k in [1, 4, 16, 64]:
        lam = base * k * rng.lognormal(0, .6, L)
        y = rng.poisson(lam)
        agg.append({"bins": k, "meanCount": sig(base * k, 3), "spearman": sig(stats.spearmanr(lam, y).statistic, 3)})
    return {"design": f"{L} locations; true rate = mean x lognormal(0, 0.6) spatial variation; observed = Poisson(true rate); the predictor outputs the true rate exactly",
            "byMean": rows, "aggregation": agg}


def simulations():
    import sklearn
    rng = np.random.default_rng(0)
    return {
        "id": "simulations", "title": "Seeded simulations with a known ground truth",
        "provenance": {"source": "simulated", "seed": 0, "script": "scripts/datasets/build.py", "generated": NOW,
                       "versions": versions(sklearn=sklearn.__version__),
                       "note": "Simulations show a mechanism under stated assumptions; they are not observations of real tissue."},
        "pseudoreplication": pseudoreplication(rng),
        "donorShortcut": donor_shortcut(rng),
        "integration": integration(rng),
        "noiseCeiling": noise_ceiling(rng),
    }


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    which = sys.argv[1:] or ["simulations", "pbmc3k"]
    for name in which:
        data = {"simulations": simulations, "pbmc3k": pbmc3k}[name]()
        (OUT / f"{name}.json").write_text(json.dumps(data, indent=1) + "\n")
        print(f"wrote data/datasets/{name}.json")
