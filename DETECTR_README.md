# CRISPR-Cas12a (DETECTR) Simulator

This is a browser-based classroom model, not a calibrated diagnostic test or a wet-lab protocol. The scenario selector provides conceptual learning contexts only; sequence design, FASTA files and in-person protocol materials are not included. The coefficients, mismatch categories and RFU threshold reproduce illustrative assumptions from the original proposal.

## Run locally

From the website root:

```sh
python -m http.server 8000
```

Open `http://localhost:8000/crispr-detectr.html`. The Python engine uses Pyodide 0.27.7 (same version as the existing AST inspector) via jsDelivr. An internet connection is necessary for the first runtime load. Python code is not executed by a server. The worker runs bundled code and accepts JSON data, not user-submitted code.

## Model and offline calibration

`simulations/models/detectr_models.py` defines the ordinary importable scalar functions. `simulations/detectr.py` calls that model, validates the six parameters and returns a time course, and `simulations/calibrate_models.py` fits trusted local model functions using CSV data. The browser uses the same model file. There is no duplicate JS RFU model.

```sh
python -m pip install -r simulations/requirements-calibration.txt
python -m simulations.calibrate_models --data data/calibration/detectr_synthetic_example.csv --group experiment_id --validation-fraction 0.25 --method least_squares --output fitted.json
```

The bundled CSV is synthetic. The empty CSV template supplies headers only. `--method` accepts `least_squares`, `batch_gradient_descent`, and `lbfgsb`. `--fit` selects comma-separated numeric model parameters; `--initial` and `--bounds` accept JSON objects (parameter names mapped to numeric values or [lower,upper] pairs). Use grouped validation for related time-course measurements. Do not mistake a low residual or full-rank fit for experimental validation. For the DETECTR teaching model the browser rejects invalid parameters, including unordered mismatch penalties; the generic optimizer uses box constraints and does not impose coupled constraints. `converged`, solver messages and Jacobian rank (least-squares only) appear in the output. Import a valid JSON in Step 2 of the simulator.

To fit a different scalar function, add a trusted Python script to `simulations/models/` and use `--model simulations.models.example_model:unreal_model_H_x --inputs x --response observed`. Numeric default arguments outside the selected input columns are fitted parameters. The calibrator imports trusted local modules and is not a service for arbitrary user code.

## Testing

```sh
python -m unittest discover -s tests -p test_detectr.py -v
```

The rebuilt release is a recovery of the earlier feature set, not an identical copy of the previously generated ZIP. The two accessible calibration CSVs were recovered unchanged; remaining files were reconstructed. Existing OT-2 and electrophoresis engines are not replaced.
