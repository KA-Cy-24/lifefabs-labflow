import unittest
from simulations.detectr import assayParameters, detectrSimulation, validate_parameters, DEFAULT_PARAMETERS
from simulations.models.detectr_models import detectr_model


class DetectrTests(unittest.TestCase):
    def test_origin(self):
        self.assertEqual(detectr_model(0, 80, 90, 0), 0)

    def test_negative_control(self):
        self.assertAlmostEqual(detectr_model(30, 80, 90, 0, False), 150)

    def test_opacity_limits(self):
        self.assertEqual(detectrSimulation.opacity(200), 0)
        self.assertEqual(detectrSimulation.opacity(600), 1)

    def test_course(self):
        course = detectrSimulation(assayParameters()).time_course()
        self.assertEqual(len(course), 121)
        self.assertEqual(course[60]['time_minutes'], 30)
        self.assertTrue(course[60]['target_positive'])
        self.assertFalse(course[60]['control_positive'])

    def test_bad_input(self):
        with self.assertRaises(ValueError):
            assayParameters(on_target_score = 101)

    def test_bad_parameter(self):
        with self.assertRaises(ValueError):
            validate_parameters(dict(DEFAULT_PARAMETERS, noise_coefficient = -1))

    def test_parameter_order(self):
        with self.assertRaises(ValueError):
            validate_parameters(dict(DEFAULT_PARAMETERS, multiple_penalty = .9))

    def test_fit_import(self):
        import json
        from pathlib import Path
        fit = json.loads(Path('data/calibration/detectr_synthetic_fit.json').read_text(encoding='utf-8'))
        params = validate_parameters(fit['parameters'])
        self.assertAlmostEqual(params['maximum_signal'], 850, places=5)
        self.assertAlmostEqual(params['rate_coefficient'], .25, places=5)


if __name__ == '__main__':
    unittest.main()
