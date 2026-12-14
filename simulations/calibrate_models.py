"""Fit a trusted local scalar Python function to CSV observations.

Import a model by module:function; this executes trusted local Python imports.
Do not pass untrusted module names or code. Runs locally, not in the browser.
"""
import argparse
import csv
import hashlib
import importlib
import inspect
import json
from pathlib import Path
import numpy as np
from scipy.optimize import least_squares, minimize

DEFAULT_MODEL = 'simulations.models.detectr_models:detectr_model'
DEFAULT_INPUTS = 'time_minutes,on_target_score,off_target_score,seed_mismatches,target_present'


def parse_value(value):
    value = value.strip()
    if value.lower() in ('true', 'false'):
        return value.lower() == 'true'
    try:
        result = float(value)
        if not np.isfinite(result):
            raise ValueError('Nonfinite CSV value')
        return int(result) if result.is_integer() else result
    except ValueError:
        # Non-numeric data can be a category, but NaN and infinity are not allowed.
        if not value or value.lower() in ('nan', 'inf', '-inf', '+inf', 'infinity'):
            raise ValueError(f'Invalid CSV value: {value!r}')
        return value


def metrics(observed, predicted):
    residual = predicted - observed
    denominator = np.sum((observed - np.mean(observed)) ** 2)
    return {'rmse': float(np.sqrt(np.mean(residual ** 2))),
            'mae': float(np.mean(np.abs(residual))),
            'r2': float(1 - np.sum(residual ** 2) / denominator) if denominator else None,
            'n': len(observed)}


def fit_model(model, inputs, observed, initial, bounds, method = 'least_squares',
              learning_rate = 0.01, epochs = 2000):
    """Batch fitting with scaled variables; numerical gradients for arbitrary models."""
    names = list(initial)
    x0 = np.array([initial[n] for n in names], dtype = float)
    lower = np.array([bounds[n][0] for n in names], dtype = float)
    upper = np.array([bounds[n][1] for n in names], dtype = float)
    if not len(names) or not np.isfinite(x0).all() or np.any(lower >= upper) or np.any(x0 < lower) or np.any(x0 > upper):
        raise ValueError('Invalid initial values or bounds')
    scale = np.maximum(np.abs(x0), 0.01)
    response_scale = max(float(np.std(observed)), 1.0)
    lo, hi = lower / scale, upper / scale
    q0 = x0 / scale

    def predict(q, rows = inputs):
        params = dict(zip(names, q * scale))
        values = np.asarray([model(**row, **params) for row in rows], dtype = float)
        if values.ndim != 1 or not np.isfinite(values).all():
            raise ValueError('Model must return finite scalar predictions')
        return values

    def residual(q):
        return (predict(q) - observed) / response_scale

    def loss(q):
        return float(np.mean(residual(q) ** 2))

    if method == 'least_squares':
        fit = least_squares(residual, q0, bounds = (lo, hi), max_nfev = epochs)
        q, success, message = fit.x, bool(fit.success), str(fit.message)
        rank = int(np.linalg.matrix_rank(fit.jac))
    elif method == 'lbfgsb':
        fit = minimize(loss, q0, method = 'L-BFGS-B', bounds = list(zip(lo, hi)),
                       options = {'maxiter': epochs})
        q, success, message, rank = fit.x, bool(fit.success), str(fit.message), None
    elif method == 'batch_gradient_descent':
        q = q0.copy()
        success, message, rank = False, 'Epoch limit reached', None
        for _ in range(epochs):
            gradient = np.zeros_like(q)
            for j in range(len(q)):
                step = 1e-5 * max(1., abs(q[j]))
                plus, minus = q.copy(), q.copy()
                plus[j], minus[j] = min(hi[j], q[j] + step), max(lo[j], q[j] - step)
                gradient[j] = (loss(plus) - loss(minus)) / (plus[j] - minus[j])
            rate = learning_rate
            previous = loss(q)
            for attempt in range(30):
                candidate = np.clip(q - rate * gradient, lo, hi)
                if loss(candidate) <= previous:
                    break
                rate *= 0.5
            else:
                message = 'No decreasing step found'; break
            if np.linalg.norm(candidate - q) < 1e-8:
                q = candidate; success, message = True, 'Parameter step tolerance reached'; break
            q = candidate
    else:
        raise ValueError('Unknown optimizer')
    return {'parameters': dict(zip(names, (q * scale).tolist())), 'converged': success,
            'message': message, 'jacobian_rank': rank, 'fitted_parameter_count': len(names)}


def main(argv = None):
    parser = argparse.ArgumentParser(description = __doc__)
    parser.add_argument('--model', default = DEFAULT_MODEL)
    parser.add_argument('--data', required = True, type = Path)
    parser.add_argument('--inputs', default = DEFAULT_INPUTS)
    parser.add_argument('--response', default = 'observed_rfu')
    parser.add_argument('--group')
    parser.add_argument('--validation-fraction', type = float, default = 0.0)
    parser.add_argument('--method', choices = ['least_squares', 'batch_gradient_descent', 'lbfgsb'], default = 'least_squares')
    parser.add_argument('--output', type = Path, required = True)
    parser.add_argument('--initial', default = '{}', help = 'JSON object of initial parameter overrides')
    parser.add_argument('--bounds', default = '{}', help = 'JSON object of parameter: [lower, upper]')
    parser.add_argument('--fit', help = 'Comma-separated parameters to fit; others fixed at initial/default values')
    parser.add_argument('--learning-rate', type = float, default = 0.01)
    parser.add_argument('--epochs', type = int, default = 2000)
    parser.add_argument('--seed', type = int, default = 42)
    args = parser.parse_args(argv)
    if not 0 <= args.validation_fraction < 1 or args.epochs < 1 or args.learning_rate <= 0:
        parser.error('Invalid validation fraction, epochs or learning rate')
    module, name = args.model.split(':', 1)
    model = getattr(importlib.import_module(module), name)
    columns = [s.strip() for s in args.inputs.split(',')]
    defaults = {n: p.default for n, p in inspect.signature(model).parameters.items()
                if n not in columns and type(p.default) in (int, float)}
    overrides = json.loads(args.initial)
    if set(overrides) - set(defaults):
        raise ValueError('Unknown parameter override')
    defaults.update(overrides)
    fitted_names = args.fit.split(',') if args.fit else list(defaults)
    if len(set(fitted_names)) != len(fitted_names) or not set(fitted_names) <= set(defaults):
        raise ValueError('Unknown or duplicate fit parameter')
    initial = {n: defaults[n] for n in fitted_names}
    fixed = {n: v for n, v in defaults.items() if n not in fitted_names}
    bounds = {n: [-np.inf, np.inf] for n in initial}
    if args.model == DEFAULT_MODEL:
        bounds = {n: ([0, 1] if n.endswith('penalty') else [0, 1e6]) for n in initial}
    override_bounds = json.loads(args.bounds)
    if set(override_bounds) - set(initial):
        raise ValueError('Bounds supplied for unknown or fixed parameter')
    bounds.update(override_bounds)
    with args.data.open(encoding = 'utf-8-sig', newline = '') as handle:
        records = list(csv.DictReader(handle))
    if not records:
        raise ValueError('CSV contains no observations')
    rows = [{n: parse_value(r[n]) for n in columns} for r in records]
    observed = np.asarray([float(r[args.response]) for r in records])
    if not np.isfinite(observed).all():
        raise ValueError('Response contains nonfinite values')
    rng = np.random.default_rng(args.seed)
    groups = np.array([r[args.group] for r in records]) if args.group else np.arange(len(rows))
    validation = np.zeros(len(rows), dtype = bool)
    if args.validation_fraction:
        unique = np.unique(groups)
        if len(unique) < 2:
            raise ValueError('Need two or more groups for a validation split')
        n = min(len(unique) - 1, max(1, round(len(unique) * args.validation_fraction)))
        validation = np.isin(groups, rng.choice(unique, n, replace = False))
    train = ~validation
    def wrapped(**kwargs):
        return model(**kwargs, **fixed)
    fit = fit_model(wrapped, [r for r, keep in zip(rows, train) if keep], observed[train], initial,
                    bounds, args.method, args.learning_rate, args.epochs)
    fit['parameters'].update(fixed)
    predicted = np.asarray([model(**r, **fit['parameters']) for r in rows])
    fit.update(model = args.model, method = args.method, data_sha256 = hashlib.sha256(args.data.read_bytes()).hexdigest(),
               training = metrics(observed[train], predicted[train]),
               validation = metrics(observed[validation], predicted[validation]) if validation.any() else None,
               group = args.group, seed = args.seed, note = 'Fit to supplied CSV; not independent diagnostic validation.')
    args.output.parent.mkdir(parents = True, exist_ok = True)
    args.output.write_text(json.dumps(fit, indent = 2, allow_nan = False) + '\n', encoding = 'utf-8')
    residual_path = args.output.with_suffix('.residuals.csv')
    with residual_path.open('w', encoding = 'utf-8', newline = '') as handle:
        writer = csv.writer(handle)
        writer.writerow(['row', 'group', 'split', 'observed', 'predicted', 'residual'])
        for i, (a, b) in enumerate(zip(observed, predicted)):
            writer.writerow([i + 1, groups[i], 'validation' if validation[i] else 'train', a, b, a - b])
    print(json.dumps(fit, indent = 2))
    return fit


if __name__ == '__main__':
    main()
