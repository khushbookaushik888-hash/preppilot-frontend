import json
import os
import time
from numbers import Real
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union
import joblib
import numpy as np
import pandas as pd

class ReadinessPredictor:
    """
    Inference module for PrePilot interview readiness prediction.
    Loads the persistent Scikit-learn Pipeline and provides robust input
    validation, graceful handling of missing/unseen values, and probability estimation.
    """
    _instance: Optional["ReadinessPredictor"] = None

    def __init__(
        self,
        model_path: Optional[Union[str, Path]] = None,
        metadata_path: Optional[Union[str, Path]] = None
    ):
        base_dir = Path(__file__).resolve().parent

        if model_path is None:
            model_path = base_dir / "preppilot_readiness_model.joblib"
        self.model_path = Path(model_path)

        if metadata_path is None:
            metadata_path = base_dir / "model_metadata.json"
            if not metadata_path.exists():
                metadata_path = base_dir.parent / "model_metadata.json"
        self.metadata_path = Path(metadata_path)

        if not self.model_path.exists():
            raise FileNotFoundError(
                f"Model file not found at: {self.model_path}. "
                "Ensure Phase 1 export has completed."
            )

        # Measure model loading time
        start_load = time.perf_counter()
        self.model = joblib.load(self.model_path)
        self.load_time_seconds = time.perf_counter() - start_load

        # Load metadata
        if self.metadata_path.exists():
            with open(self.metadata_path, "r", encoding="utf-8") as f:
                self.metadata = json.load(f)
        else:
            self.metadata = {}

        self.numeric_features = self.metadata.get(
            "feature_specifications", {}
        ).get("numeric_features", [])

        self.categorical_features = self.metadata.get(
            "feature_specifications", {}
        ).get("categorical_features", [])

        self.medians = self.metadata.get(
            "feature_specifications", {}
        ).get("numeric_medians", {})

        self.supported_roles = self.metadata.get(
            "feature_specifications", {}
        ).get("supported_target_roles", [
            "AI/ML Engineer",
            "Data Engineer / Analyst",
            "Full Stack Web Developer",
            "Software Development Engineer (SDE)",
            "Technical Support / QA Engineer"
        ])

        self.feature_columns = self.numeric_features + self.categorical_features
        self.classes = list(self.model.classes_)

    @classmethod
    def get_instance(cls) -> "ReadinessPredictor":
        """Singleton accessor to prevent reloading the model from disk on every invocation."""
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance

    def validate_and_sanitize(self, profile: Dict[str, Any]) -> Tuple[bool, Dict[str, Any], List[str]]:
        """
        Validates every model feature without imputing, clamping, or inventing values.
        Returns: (is_valid, sanitized_profile, warnings_list)
        """
        if not isinstance(profile, dict):
            return False, {}, ["Input profile must be a dictionary."]

        sanitized: Dict[str, Any] = {}
        errors: List[str] = []
        integer_features = {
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

        # 1. Process Numeric Features
        for feat in self.numeric_features:
            val = profile.get(feat, None)
            if val is None or val == "":
                errors.append(f"Missing required numeric feature '{feat}'.")
                continue

            if isinstance(val, bool) or not isinstance(val, Real):
                errors.append(f"Invalid numeric type for '{feat}'.")
                continue

            num_val = float(val)
            if not np.isfinite(num_val):
                errors.append(f"'{feat}' must be a finite number.")
                continue

            if feat in integer_features and not num_val.is_integer():
                errors.append(f"'{feat}' must be a whole number.")
                continue

            if feat == "age" and num_val < 1:
                errors.append("'age' must be greater than zero.")
                continue
            if feat == "cgpa" and not 0 <= num_val <= 10:
                errors.append("'cgpa' must be between 0 and 10.")
                continue
            if ("score" in feat or "percentage" in feat) and not 0 <= num_val <= 100:
                errors.append(f"'{feat}' must be between 0 and 100.")
                continue
            if feat == "study_hours_per_week" and not 0 <= num_val <= 168:
                errors.append("'study_hours_per_week' must be between 0 and 168.")
                continue
            if feat in integer_features - {"age"} and num_val < 0:
                errors.append(f"'{feat}' cannot be negative.")
                continue
            if feat == "prepilot_usage_hours" and num_val < 0:
                errors.append("'prepilot_usage_hours' cannot be negative.")
                continue

            sanitized[feat] = num_val

        # 2. Process Categorical Features
        categorical_options = {
            "target_role_match": self.supported_roles,
            "university_year": self.metadata.get("feature_specifications", {}).get("supported_years", []),
            "degree": self.metadata.get("feature_specifications", {}).get("supported_degrees", []),
            "specialization": self.metadata.get("feature_specifications", {}).get("supported_specializations", []),
        }
        for feat in self.categorical_features:
            value = profile.get(feat)
            if not isinstance(value, str) or not value.strip():
                errors.append(f"Missing or invalid required categorical feature '{feat}'.")
                continue

            category = value.strip()
            allowed_values = categorical_options.get(feat, [])
            if category not in allowed_values:
                errors.append(f"Unsupported value for '{feat}': '{category}'.")
                continue
            sanitized[feat] = category

        if "coding_questions_solved" in sanitized and "coding_questions_attempted" in sanitized:
            if sanitized["coding_questions_solved"] > sanitized["coding_questions_attempted"]:
                errors.append("'coding_questions_solved' cannot exceed 'coding_questions_attempted'.")

        difficulty_features = ("easy_questions_solved", "medium_questions_solved", "hard_questions_solved")
        if all(feature in sanitized for feature in difficulty_features) and "coding_questions_solved" in sanitized:
            difficulty_total = sum(sanitized[feature] for feature in difficulty_features)
            if difficulty_total > sanitized["coding_questions_solved"]:
                errors.append("Difficulty-tier solved totals cannot exceed 'coding_questions_solved'.")

        if errors:
            return False, {}, errors
        return True, sanitized, []

    def predict(self, profile: Dict[str, Any]) -> Dict[str, Any]:
        """
        Executes prediction without retraining.
        Measures exact inference execution time and returns class label,
        individual probabilities, confidence, and validation status.
        """
        start_time = time.perf_counter()

        is_valid, sanitized_profile, warnings = self.validate_and_sanitize(profile)
        if not is_valid:
            latency_ms = (time.perf_counter() - start_time) * 1000.0
            return {
                "status": "error",
                "error_code": "invalid_input",
                "error_message": "; ".join(warnings),
                "predicted_class": None,
                "confidence": None,
                "probabilities": None,
                "target_role": None,
                "inference_time_ms": round(latency_ms, 3),
                "warnings": warnings
            }

        try:
            # Build 1-row DataFrame preserving exact column order
            input_df = pd.DataFrame([sanitized_profile])[self.feature_columns]

            # Model inference (transform + predict)
            preds = self.model.predict(input_df)
            probas = self.model.predict_proba(input_df)[0]

            predicted_class = str(preds[0])
            prob_dict = {
                cls: round(float(prob), 4)
                for cls, prob in zip(self.classes, probas)
            }
            confidence = round(float(np.max(probas)), 4)

            latency_ms = (time.perf_counter() - start_time) * 1000.0

            return {
                "status": "success",
                "predicted_class": predicted_class,
                "confidence": confidence,
                "probabilities": prob_dict,
                "target_role": sanitized_profile.get("target_role_match"),
                "inference_time_ms": round(latency_ms, 3),
                "warnings": warnings
            }

        except Exception as e:
            latency_ms = (time.perf_counter() - start_time) * 1000.0
            return {
                "status": "error",
                "error_code": "inference_failed",
                "error_message": f"Inference execution failed: {str(e)}",
                "predicted_class": None,
                "confidence": None,
                "probabilities": None,
                "target_role": sanitized_profile.get("target_role_match"),
                "inference_time_ms": round(latency_ms, 3),
                "warnings": warnings
            }

    def predict_batch(self, profiles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Batch prediction utility for evaluating multiple student profiles."""
        return [self.predict(p) for p in profiles]


def predict_readiness(profile: Dict[str, Any], model_path: Optional[str] = None) -> Dict[str, Any]:
    """Top-level convenience function for single-profile prediction."""
    predictor = ReadinessPredictor.get_instance() if model_path is None else ReadinessPredictor(model_path=model_path)
    return predictor.predict(profile)


if __name__ == "__main__":
    print("Testing ReadinessPredictor directly from CLI...")
    predictor = ReadinessPredictor()
    print(f"Model loaded successfully in {predictor.load_time_seconds:.4f} seconds.")

    sample = {
        "cgpa": 8.8,
        "target_role_match": "Software Development Engineer (SDE)",
        "dsa_score": 85.0,
        "python_score": 80.0,
        "coding_questions_solved": 420,
        "medium_questions_solved": 210,
        "mock_interview_score": 82.0,
        "communication_score": 78.0
    }

    result = predictor.predict(sample)
    print("\nInference Output:")
    print(json.dumps(result, indent=2))
