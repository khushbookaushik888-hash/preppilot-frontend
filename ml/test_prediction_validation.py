import json
import unittest
from pathlib import Path

import numpy as np

from predict import ReadinessPredictor


class SyntheticModel:
    classes_ = np.array(["Poor", "Average", "Good", "Excellent"])

    def __init__(self):
        self.received_columns = None

    def predict(self, frame):
        self.received_columns = list(frame.columns)
        return np.array(["Good"])

    def predict_proba(self, frame):
        return np.array([[0.1, 0.2, 0.6, 0.1]])


def build_synthetic_profile(predictor):
    profile = {}
    integer_fields = {
        "age",
        "programming_experience_months",
        "coding_questions_attempted",
        "coding_questions_solved",
        "easy_questions_solved",
        "medium_questions_solved",
        "hard_questions_solved",
        "projects_count",
        "certifications_count",
        "prepilot_tests_taken",
    }

    for feature in predictor.numeric_features:
        if feature == "age":
            profile[feature] = 21
        elif feature == "cgpa":
            profile[feature] = 8.0
        elif feature == "coding_questions_attempted":
            profile[feature] = 10
        elif feature == "coding_questions_solved":
            profile[feature] = 6
        elif feature == "easy_questions_solved":
            profile[feature] = 2
        elif feature == "medium_questions_solved":
            profile[feature] = 3
        elif feature == "hard_questions_solved":
            profile[feature] = 1
        elif feature in integer_fields:
            profile[feature] = 1
        elif feature == "study_hours_per_week":
            profile[feature] = 20.0
        else:
            profile[feature] = 70.0

    feature_spec = predictor.metadata["feature_specifications"]
    profile["degree"] = feature_spec["supported_degrees"][0]
    profile["university_year"] = feature_spec["supported_years"][0]
    profile["specialization"] = feature_spec["supported_specializations"][0]
    profile["target_role_match"] = feature_spec["supported_target_roles"][0]
    return profile


class PredictionValidationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        metadata_path = Path(__file__).with_name("model_metadata.json")
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        cls.predictor = object.__new__(ReadinessPredictor)
        cls.predictor.metadata = metadata
        feature_spec = metadata["feature_specifications"]
        cls.predictor.numeric_features = feature_spec["numeric_features"]
        cls.predictor.categorical_features = feature_spec["categorical_features"]
        cls.predictor.medians = feature_spec["numeric_medians"]
        cls.predictor.supported_roles = feature_spec["supported_target_roles"]
        cls.predictor.feature_columns = cls.predictor.numeric_features + cls.predictor.categorical_features
        cls.predictor.classes = ["Poor", "Average", "Good", "Excellent"]
        cls.predictor.model = SyntheticModel()

    def setUp(self):
        self.profile = build_synthetic_profile(self.predictor)
        self.predictor.model = SyntheticModel()

    def test_complete_synthetic_profile_uses_exact_metadata_features(self):
        result = self.predictor.predict(self.profile)

        self.assertEqual(result["status"], "success")
        self.assertEqual(result["predicted_class"], "Good")
        self.assertEqual(len(self.predictor.model.received_columns), 37)
        self.assertEqual(self.predictor.model.received_columns, self.predictor.feature_columns)
        self.assertNotIn("mode", result)

    def test_missing_features_are_rejected_without_imputation(self):
        del self.profile["age"]

        valid, sanitized, errors = self.predictor.validate_and_sanitize(self.profile)

        self.assertFalse(valid)
        self.assertEqual(sanitized, {})
        self.assertTrue(any("'age'" in error for error in errors))

    def test_invalid_ranges_and_fractional_counts_are_rejected(self):
        for field, value in (
            ("cgpa", 10.1),
            ("attendance_percentage", -1),
            ("study_hours_per_week", 169),
            ("dsa_score", 101),
            ("projects_count", 1.5),
        ):
            with self.subTest(field=field):
                invalid_profile = {**self.profile, field: value}
                valid, _, errors = self.predictor.validate_and_sanitize(invalid_profile)
                self.assertFalse(valid)
                self.assertTrue(errors)

    def test_inconsistent_coding_counts_are_rejected(self):
        self.profile["easy_questions_solved"] = 4
        self.profile["medium_questions_solved"] = 4
        self.profile["hard_questions_solved"] = 2

        valid, _, errors = self.predictor.validate_and_sanitize(self.profile)

        self.assertFalse(valid)
        self.assertTrue(any("Difficulty-tier" in error for error in errors))

    def test_unsupported_categories_are_rejected(self):
        self.profile["specialization"] = "IT"

        valid, _, errors = self.predictor.validate_and_sanitize(self.profile)

        self.assertFalse(valid)
        self.assertTrue(any("specialization" in error for error in errors))


if __name__ == "__main__":
    unittest.main()
