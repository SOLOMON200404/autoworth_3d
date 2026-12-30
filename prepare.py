"""Create a canonical, de-duplicated listing table from the two Kaggle archives."""

import json, re, zipfile
import pandas as pd


def number(s):
    return pd.to_numeric(
        s.astype(str).str.replace(",", "").str.extract(r"(\d+\.?\d*)")[0],
        errors="coerce",
    )


def clean():
    a = pd.read_csv(
        zipfile.ZipFile("shashi0dev.zip").open("indian_used_cars_raw_57480.csv")
    )
    a = a.rename(
        columns=dict(
            manufacturing_year="year",
            fuel_type="fuel",
            transmission_type="gear",
            number_of_owners="owners",
            km_driven="km",
        )
    )
    a["model"] = [
        m if m.lower().startswith(b.lower() + " ") else b + " " + m
        for b, m in zip(a.brand, a.model)
    ]
    rows = []
    with zipfile.ZipFile("sumangoudakaggle.zip") as z:
        for k in sorted(z.namelist()):
            if not k.endswith(".json"):
                continue
            s = z.read(k).decode("utf-8-sig").strip()
            cars = (
                json.loads(s)
                if s.startswith("[")
                else [json.loads(l) for l in s.splitlines() if l.strip()]
            )
            rows.extend(dict(c, city=k.split("/")[0]) for c in cars)
    b = pd.DataFrame(rows)
    b = b.loc[~b.url.str.split("?").str[0].duplicated()].copy()
    b["price"] = number(b.Price) * b.Price.str.extract("(Lakh|Crore)")[0].map(
        {"Lakh": 100000, "Crore": 10000000}
    ).fillna(1)
    b["owners"] = (
        b.Ownership.str.split()
        .str[0]
        .map(dict(First=1, Second=2, Third=3, Fourth=4, Fifth=5))
    )
    b = b.rename(
        columns={
            "Year of Manufacture": "year",
            "Kms Driven": "km",
            "Fuel Type": "fuel",
            "Transmission": "gear",
            "car_name": "model",
        }
    )
    cols = "model year km fuel gear owners city price".split()
    d = pd.concat([b[cols], a[cols]], ignore_index=True).dropna().copy()
    for c in ("year", "km", "owners"):
        d[c] = number(d[c])
    d = d[
        d.year.between(2005, 2025)
        & d.km.between(100, 350000)
        & d.price.between(25000, 25000000)
        & d.owners.between(1, 5)
    ].copy()
    d.gear = d.gear.str.replace(r"\s*\(.*", "", regex=True).replace(
        {"Clutchless Manual": "Manual"}
    )
    d.fuel = d.fuel.str.replace(".*Hybrid.*", "Hybrid", regex=True)
    d = d[
        d.gear.isin(["Manual", "Automatic"])
        & d.fuel.isin(["Petrol", "Diesel", "CNG", "Electric", "Hybrid", "LPG"])
    ].copy()
    d.city = d.city.str.strip().replace(
        {
            "New Delhi": "Delhi",
            "Bengaluru": "Bangalore",
            "Gurugram": "Gurgaon",
            "Cochin": "Kochi",
        }
    )
    d.model = (
        d.model.str.replace(r"\s*\[.*?\]", "", regex=True)
        .str.replace("Maruti Suzuki ", "Maruti ", regex=False)
        .str.replace(r"^Maruti Wagon R (1.0|1.2)$", "Maruti Wagon R", regex=True)
        .str.replace("Hyundai Elite i20", "Hyundai i20", regex=False)
        .str.replace(r"\s+", " ", regex=True)
        .str.strip()
    )
    canon = {
        re.sub("[^a-z0-9]", "", m.lower()): m
        for m in reversed(d.model.value_counts().index)
    }
    d.model = d.model.map(lambda m: canon[re.sub("[^a-z0-9]", "", m.lower())])
    d["brand"] = d.model.map(
        lambda s: next(
            (
                b
                for b in ("Land Rover", "Mercedes-Benz", "Force Motors", "Rolls-Royce")
                if s.startswith(b + " ")
            ),
            s.split()[0],
        )
    )
    d = d.astype({k: int for k in ["year", "km", "owners", "price"]})
    d = d.drop_duplicates(["model", "year", "fuel", "gear", "km", "price"])
    d = d.drop_duplicates(["model", "year", "fuel", "gear", "km", "owners", "city"])
    print("input", len(a), len(rows), "clean", len(d))
    return d.sort_values(cols).reset_index(drop=True)


if __name__ == "__main__":
    clean().to_csv("clean.csv", index=False)
