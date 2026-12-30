"""AutoWorth listing estimate service. Only the tested vehicle catalogue is accepted."""

import csv
import gzip
import json
import math
from collections import defaultdict
from pathlib import Path
from statistics import median

from catboost import CatBoostRegressor
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

static = Path(__file__).resolve().parent / "static"
root = static.parents[1] / "artifacts"
report = json.loads((root / "report.json").read_text())
anchors = json.loads((root / "anchors.json").read_text())
model = CatBoostRegressor()
model.load_model(str(root / "value.cbm"))
assert model.feature_names_ == [
    "brand",
    "model",
    "fuel",
    "gear",
    "city",
    "year",
    "km",
    "owners",
]
groups = defaultdict(list)
brands = {}
with gzip.open(root / "refs.csv.gz", "rt", encoding="utf8") as file:
    for r in csv.DictReader(file):
        key = (r["model"], int(r["year"]), r["fuel"], r["gear"])
        groups[key].append((int(r["km"]), int(r["price"]), r["city"], int(r["owners"])))
        brands[r["model"]] = r["brand"]
catalog = defaultdict(list)
for (name, year, fuel, gear), rows in sorted(groups.items()):
    catalog[name].append([year, fuel, gear, len(rows)])

app = FastAPI(title="AutoWorth India", version="3.0")


class Car(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_max_length=90)
    model: str
    year: int = Field(ge=2005, le=2025)
    fuel: str
    gear: str
    city: str
    km: int = Field(ge=100, le=350000)
    owners: int = Field(ge=1, le=5)
    asking_price: int | None = Field(default=None, ge=1, le=100000000)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "version": "3.0",
        "models": len(catalog),
        "test_rows": report["metrics"]["rows"],
    }


@app.get("/api/meta")
def meta():
    return {
        "catalog": catalog,
        "brands": brands,
        "cities": report["cities"],
        "metrics": report["metrics"],
        "training": report["train"],
        "calibration": report["calibration"],
        "held_out": report["held_out"],
        "clean": report["clean"],
        "raw": report["raw"],
    }


def estimate(c, km):
    row = [brands[c.model], c.model, c.fuel, c.gear, c.city, c.year, km, c.owners]
    log_price = float(model.predict([row], thread_count=1)[0])
    if anchors:
        log_price += (
            anchors["|".join([c.model, c.fuel, c.gear])]
            + 0.098 * (c.year - 2018)
            - 0.0000016 * (km - 65000)
            - 0.058 * (c.owners - 1)
        )
    return math.exp(log_price)


def rounded(value):
    return round(value / 1000) * 1000


@app.post("/api/predict")
def predict(c: Car):
    rows = groups.get((c.model, c.year, c.fuel, c.gear))
    if not rows or c.city not in report["cities"] + ["Other"]:
        raise HTTPException(
            422, "Select a supported model, year, fuel, gearbox and city."
        )
    p = estimate(c, c.km)
    spread = report["bands"][str(c.year >= 2018)]
    low, price, high = map(rounded, [p * math.exp(-spread), p, p * math.exp(spread)])
    local = sum(1 for row in rows if row[2] == c.city) if c.city != "Other" else 0
    close = sorted(
        rows,
        key=lambda x: abs(c.km - x[0]) / 20000
        + (x[2] != c.city) * 0.6
        + abs(x[3] - c.owners) * 0.5,
    )[:5]
    notes = []
    if len(rows) < 10:
        notes.append("Few matching listings. Treat this estimate as a rough guide.")
    if not local:
        notes.append(
            "No exact city match. The estimate relies on broader market patterns."
        )
    if not min(x[0] for x in rows) <= c.km <= max(x[0] for x in rows):
        notes.append(
            "Odometer reading is outside the observed range for this configuration."
        )
    if not any(x[3] == c.owners for x in rows):
        notes.append("No matching ownership count for this configuration.")
    ask = c.asking_price
    verdict = (
        None
        if ask is None
        else dict(
            difference=ask - price,
            label=(
                "Below range"
                if ask < low
                else "Above range" if ask > high else "Within range"
            ),
        )
    )
    return dict(
        price=price,
        low=low,
        high=high,
        verdict=verdict,
        notes=notes,
        count=len(rows),
        local=local,
        median=rounded(median(x[1] for x in rows)),
        matches=[
            dict(km=k, price=rounded(v), city=city, owners=o) for k, v, city, o in close
        ],
        scenarios=[
            dict(km=k, price=rounded(estimate(c, k)))
            for k in [c.km - 20000, c.km, c.km + 20000]
            if 100 <= k <= 350000
        ],
    )


app.mount("/static", StaticFiles(directory=static), name="static")


@app.get("/")
def index():
    return FileResponse(static / "index.html", headers={"Cache-Control": "no-cache"})
