"""Illustrative fluorescence model shared by the virtual bench and offline fitting.

The inputs are abstract classroom scores, not experimental kinetic constants.
The defaults reproduce the supplied spreadsheet equations. No sequence analysis.
"""
from math import expm1


def mismatch_penalty(seed_mismatches, single_penalty = 0.1, multiple_penalty = 0.01):
    if seed_mismatches == 0:
        return 1.0
    if seed_mismatches == 1:
        return single_penalty
    return multiple_penalty


def background_signal(time_minutes, off_target_score, noise_coefficient = 0.5):
    return (100 - off_target_score) * noise_coefficient * time_minutes


def specific_signal(time_minutes, on_target_score, seed_mismatches,
                    maximum_signal = 1000.0, rate_coefficient = 1.0,
                    single_penalty = 0.1, multiple_penalty = 0.01):
    penalty = mismatch_penalty(seed_mismatches, single_penalty, multiple_penalty)
    effective_rate = rate_coefficient * (on_target_score / 100) * penalty
    return -maximum_signal * expm1(-effective_rate * time_minutes)


def detectr_model(time_minutes, on_target_score, off_target_score, seed_mismatches,
                  target_present = True, maximum_signal = 1000.0,
                  rate_coefficient = 1.0, noise_coefficient = 0.5,
                  single_penalty = 0.1, multiple_penalty = 0.01, baseline_signal = 0.0):
    output = baseline_signal + background_signal(time_minutes, off_target_score, noise_coefficient)
    if target_present:
        output += specific_signal(time_minutes, on_target_score, seed_mismatches,
                                  maximum_signal, rate_coefficient, single_penalty, multiple_penalty)
    return output
