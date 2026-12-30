"""Select on validation only. Reserve separate calibration and test groups."""

import json, math, pathlib
import numpy as np, pandas as pd
from catboost import CatBoostRegressor
from sklearn.model_selection import GroupShuffleSplit
from prepare import clean

out = pathlib.Path("artifacts")
out.mkdir(exist_ok=True)
d = clean()


def split(data, size, seed):
    groups = data.groupby(
        ["model", "year", "fuel", "gear", data.km.floordiv(1000)]
    ).ngroup()
    i, j = next(
        GroupShuffleSplit(n_splits=1, test_size=size, random_state=seed).split(
            data, groups=groups
        )
    )
    return data.iloc[i].copy(), data.iloc[j].copy()


pool, test = split(d, 0.15, 17)
pool, cal = split(pool, 0.12, 21)
train, val = split(pool, 0.12, 43)
cols = ["brand", "model", "fuel", "gear", "city", "year", "km", "owners"]
# Support only observed combinations with enough neighbouring examples.
key = ["model", "year", "fuel", "gear"]
counts = train.groupby(key).size().rename("n").reset_index()
counts = counts[counts.n >= 3].copy()
counts = counts[counts.model.map(train.model.value_counts()) >= 40]
cities = train.city.value_counts()
cities = sorted(cities[cities >= 20].index)


def supported(t):
    return t.merge(counts, on=key)


def features(t):
    x = t[cols].copy()
    x.loc[~x.city.isin(cities), "city"] = "Other"
    return x


def metrics(t, p):
    y = t.price.to_numpy()
    e = abs(y - p) / y
    return dict(
        rows=len(y),
        mae=round(abs(y - p).mean()),
        median_pct=round(100 * np.median(e), 2),
        within20=round(100 * (e <= 0.2).mean(), 2),
        mape=round(100 * e.mean(), 2),
        r2=round(float(1 - ((y - p) ** 2).sum() / ((y - y.mean()) ** 2).sum()), 4),
    )


v = supported(val)
print(
    "train, val, cal, test",
    len(train),
    len(v),
    len(supported(cal)),
    len(supported(test)),
    flush=True,
)
# Fit a reference value for each vehicle, using only out-of-fold prices
# for training rows. This allows rare trims to borrow their model's value.
from sklearn.model_selection import GroupKFold


def reference(frame):
    r = frame.assign(
        z=np.log(frame.price)
        - 0.098 * (frame.year - 2018)
        + 0.0000016 * (frame.km - 65000)
        + 0.058 * (frame.owners - 1)
    )
    med = r.groupby("model").z.median()
    pairs = r.groupby(["model", "fuel", "gear"]).z.agg(["median", "size"]).reset_index()
    pairs["base"] = (
        pairs["median"] * pairs["size"] + med.loc[pairs.model].values * 5
    ) / (pairs["size"] + 5)
    return (
        dict(zip(pairs.model + "|" + pairs.fuel + "|" + pairs.gear, pairs.base)),
        med.to_dict(),
    )


def offsets(frame, refs):
    pair, simple = refs
    base = (
        (frame.model + "|" + frame.fuel + "|" + frame.gear)
        .map(pair)
        .fillna(frame.model.map(simple))
        .fillna(13.2)
    )
    return (
        base
        + 0.098 * (frame.year - 2018)
        - 0.0000016 * (frame.km - 65000)
        - 0.058 * (frame.owners - 1)
    ).values


refs = reference(train)
oof = np.zeros(len(train))
groups = train.groupby(
    ["model", "year", "fuel", "gear", train.km.floordiv(1000)]
).ngroup()
for i, j in GroupKFold(5).split(train, groups=groups):
    oof[j] = offsets(train.iloc[j], reference(train.iloc[i]))
best = float("inf")
scores = []
for depth, loss, adjust in [
    (7, "RMSE", False),
    (8, "MAE", False),
    (6, "MAE", True),
    (7, "RMSE", True),
]:
    m = CatBoostRegressor(
        iterations=900,
        depth=depth,
        learning_rate=0.085,
        loss_function=loss,
        random_seed=43,
        cat_features=cols[:5],
        thread_count=4,
        verbose=300,
        allow_writing_files=False,
        max_ctr_complexity=1,
        l2_leaf_reg=3,
        one_hot_max_size=10,
    )
    vo = offsets(v, refs) * adjust
    m.fit(
        features(train),
        np.log(train.price) - oof * adjust,
        eval_set=(features(v), np.log(v.price) - vo),
        early_stopping_rounds=90,
    )
    score = metrics(v, np.exp(m.predict(features(v)) + vo))
    scores.append(
        dict(depth=depth, loss=loss, adjusted=adjust, trees=m.tree_count_, **score)
    )
    print(scores[-1], flush=True)
    if score["mape"] < best:
        best = score["mape"]
        winner = m
        selected = len(scores) - 1
winner.save_model(str(out / "value.cbm"))
adjust = scores[selected]["adjusted"]
(out / "anchors.json").write_text(json.dumps(refs[0] if adjust else {}))


def predict(t):
    return np.exp(winner.predict(features(t)) + offsets(t, refs) * adjust)


c = supported(cal)
t = supported(test)
res = abs(np.log(c.price) - np.log(predict(c)))


def band(err):
    return float(np.sort(err)[math.ceil(0.8 * (len(err) + 1)) - 1])


bands = {str(age): band(res[(c.year >= 2018) == age]) for age in [False, True]}
p = predict(t)
q = np.array([bands[str(bool(y >= 2018))] for y in t.year])
report = metrics(t, p)
report["coverage"] = round(100 * (abs(np.log(t.price) - np.log(p)) <= q).mean(), 2)
baseline = train.groupby(["model", "year"]).price.median()
naive = metrics(t, t.set_index(["model", "year"]).index.map(baseline).to_numpy())
meta = dict(
    metrics=report,
    baseline=naive,
    selected=selected,
    candidates=scores,
    train=len(train),
    clean=len(d),
    raw=79387,
    calibration=len(c),
    held_out=len(test),
    bands=bands,
    cities=cities,
)
print(meta | {"cities": len(cities)}, flush=True)
(out / "report.json").write_text(json.dumps(meta, indent=2))
train.merge(counts, on=key)[cols + ["price"]].to_csv(
    out / "refs.csv.gz", index=False, compression={"method": "gzip", "mtime": 0}
)
