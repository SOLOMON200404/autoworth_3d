import unittest
from fastapi.testclient import TestClient
from app.main import app, groups, estimate, Car, report

client = TestClient(app)
payload = dict(
    model="Maruti Swift",
    year=2020,
    fuel="Petrol",
    gear="Manual",
    city="Chennai",
    km=45000,
    owners=1,
)


class Prices(unittest.TestCase):
    def test_routes(self):
        for path in [
            "/",
            "/api/meta",
            "/health",
            "/static/app.js",
            "/static/car.js",
            "/static/style.css",
        ]:
            self.assertEqual(client.get(path).status_code, 200)

    def test_catalog(self):
        for model, year, fuel, gear in groups:
            c = Car(**(payload | dict(model=model, year=year, fuel=fuel, gear=gear)))
            self.assertTrue(0 < estimate(c, c.km) < 100000000)

    def test_unsupported(self):
        for item in [
            dict(year=2026),
            dict(km=-1),
            dict(km=0),
            dict(owners=6),
            dict(gear="bad"),
            dict(city=""),
            dict(model="Fake"),
            dict(asking_price=-1),
            dict(km=1.6),
        ]:
            self.assertEqual(
                client.post("/api/predict", json=payload | item).status_code, 422
            )

    def test_estimate(self):
        v = client.post("/api/predict", json=payload).json()
        self.assertTrue(0 < v["low"] < v["price"] < v["high"])
        self.assertIsNone(v["verdict"])
        for price, label in [
            (1000, "Below range"),
            (v["price"], "Within range"),
            (9900000, "Above range"),
        ]:
            r = client.post(
                "/api/predict", json=payload | dict(asking_price=price)
            ).json()
            self.assertEqual(r["verdict"]["label"], label)
            self.assertEqual(v["price"], r["price"])
        self.assertTrue(len(v["matches"]) >= 3)


if __name__ == "__main__":
    unittest.main()
