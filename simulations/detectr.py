"""Virtual classroom bench. No browser dependencies."""
from dataclasses import dataclass
from math import isfinite
from inspect import signature
from .models.detectr_models import detectr_model

MODEL_ID = 'simulations.models.detectr_models:detectr_model'
PARAMETER_NAMES = ('maximum_signal', 'rate_coefficient', 'noise_coefficient',
                   'single_penalty', 'multiple_penalty', 'baseline_signal')
DEFAULT_PARAMETERS = {name: signature(detectr_model).parameters[name].default
                      for name in PARAMETER_NAMES}


def finite_number(value):
    return type(value) in (float, int) and isfinite(value)


def validate_parameters(parameters):
    if not isinstance(parameters, dict) or set(parameters) != set(PARAMETER_NAMES):
        raise ValueError('Expected the six named model parameters.')
    for name, value in parameters.items():
        if not finite_number(value) or not 0 <= value <= 1e6:
            raise ValueError(f'Invalid parameter: {name}')
    if not 0 <= parameters['multiple_penalty'] <= parameters['single_penalty'] <= 1:
        raise ValueError('Mismatch penalties must be ordered between zero and one.')
    return dict(parameters)


@dataclass
class assayParameters:
    on_target_score: float = 80
    off_target_score: float = 90
    seed_mismatches: int = 0

    def __post_init__(self):
        for score in (self.on_target_score, self.off_target_score):
            if not finite_number(score) or not 0 <= score <= 100:
                raise ValueError('Scores must be finite numbers between 0 and 100.')
        if type(self.seed_mismatches) != int or self.seed_mismatches not in (0, 1, 2):
            raise ValueError('Mismatch category must be 0, 1 or 2 (2 or more).')


class detectrSimulation:
    def __init__(self, inputs, parameters = None):
        self.inputs = inputs
        self.parameters = validate_parameters(DEFAULT_PARAMETERS if parameters is None else parameters)

    @staticmethod
    def opacity(rfu):
        return min(1.0, max(0.0, (rfu - 250) / 350))

    def at_time(self, time_minutes):
        if not finite_number(time_minutes) or not 0 <= time_minutes <= 60:
            raise ValueError('Time must be between 0 and 60 minutes.')
        common = (time_minutes, self.inputs.on_target_score,
                  self.inputs.off_target_score, self.inputs.seed_mismatches)
        target = detectr_model(*common, target_present = True, **self.parameters)
        control = detectr_model(*common, target_present = False, **self.parameters)
        return {'time_minutes': time_minutes, 'target_rfu': target, 'control_rfu': control,
                'target_opacity': self.opacity(target), 'control_opacity': self.opacity(control),
                'target_positive': target >= 400, 'control_positive': control >= 400}

    def time_course(self):
        return [self.at_time(i / 2) for i in range(121)]


def simulate(payload):
    inputs = assayParameters(**payload['inputs'])
    return detectrSimulation(inputs, payload.get('parameters')).time_course()
