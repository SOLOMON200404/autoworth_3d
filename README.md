# AutoWorth India

Estimate historical Indian used-car asking prices. The FastAPI application serves a locally bundled Three.js preview, conditional vehicle controls, a comparison against the seller's asking price, listing examples, odometer scenarios, local shortlists and a print view. Paint and asking price do not influence the model. The 3D body is illustrative.

## Run

Use Python 3.12. The repository includes the tested model and inference files. No database, secret, or external API is required.

    pip install -r requirements.txt
    uvicorn app.main:app --host 127.0.0.1 --port 8000
    pip install httpx
    python test_app.py

Alternatively run Docker with port 8000. Render checks /health. See /docs for the schema. Version 3 replaces the brand-only prediction contract. Read /api/meta to select an available combination before posting JSON to /api/predict.

    {"model":"Maruti Swift","year":2020,"km":45000,"fuel":"Petrol","gear":"Manual","owners":1,"city":"Chennai","asking_price":550000}

## Data and training

Download the following original archives to the project root, named as listed. Do not use the numeric copy alongside the raw CSV. Keep all source archives private.

* shashi0dev.zip — [Shashi (2025), Indian Used Car Listings](https://www.kaggle.com/datasets/shashi0dev/indian-used-car-listings-57480-clean-records), 57,480 listings. Kaggle metadata lists CC0. The author's README describes research and educational use. This application is an educational price estimator.
* sumangoudakaggle.zip — [Second Hand Car Dataset (CarDekho), sumangoudakaggle](https://www.kaggle.com/datasets/sumangoudakaggle/second-hand-car-dataset-cardekho), April 2026 release, 21,907 input records. Kaggle metadata lists MIT. Only normalized vehicle fields are used.
* No listing URLs, seller names, photos or contact details are needed at inference. Older v3 training data remains in data/ for reference only.

Install scikit-learn==1.8.0 alongside requirements.txt and run python pipeline.py. Replace all four inference artifacts together after testing. The Docker build loads the committed artifacts without retraining. The dataset checksums are in sources.sha256.

## Evaluation

After normalization, deduplication and filters for usable year, price, owner count and odometer, 58,558 records remained. Group splits keep model, year, fuel, gearbox and 1,000 km bucket together. This does not rule out all relistings. Results measure within-snapshot generalization, not future prices. The pipeline evaluates only models with at least 40 training rows and exact model/year/fuel/gear combinations with at least 3. A city with fewer than 20 training records maps to Other.

The training split contains 38,549 vehicles. We selected the lowest validation MAPE on 4,603 supported validation rows from four CatBoost configurations. The winning model predicts a log-price residual against a model and powertrain anchor, with fixed age, distance and ownership offsets. Training anchors use five out-of-fold groups. For inference, the anchor uses the entire training partition. The optional asking price is only applied after prediction. The range uses an 80th percentile absolute log residual on 5,203 supported calibration cases split by manufacture year before/after 2018.

Of 8,786 held-out records, 7,713 were supported. Before UI rounding, median absolute percentage error was 10.68%, MAPE 14.74%, MAE INR 84,311, R² 0.9476 and 77.03% within 20%. Range coverage was 79.76% overall. The model/year median baseline on the same examples had MAE INR 99,169. These figures are not a direct comparison with the previous app, which used a different dataset. An earlier model was evaluated on this same test split during development. Future releases should validate on fresh listings.

The data does not establish transaction prices, exact trim, damage, battery health or market drift. Inspect the vehicle and check current local quotes. Do not interpret an individual range as a guarantee.
