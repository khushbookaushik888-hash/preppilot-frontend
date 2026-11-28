"""
PrePilot 2.0 Practical Scenario & Skill Transfer Engine
Generates project failure and constraint-change challenges evaluated against defined rubrics.
"""
from typing import Dict, Any, List

PRACTICAL_SCENARIOS = {
    "random_forest_failure": {
        "scenario_id": "SCEN-01",
        "title": "Machine Learning Failure Diagnosis: High-Class Bias",
        "domain": "Machine Learning",
        "prompt": "Scenario: Your Random Forest readiness model was deployed, and during initial testing, it predicts almost every candidate (98%) as 'Ready' (severe class imbalance/leakage). Describe the step-by-step diagnostic procedure you would follow to locate the root cause. What specific metrics or code artifacts would you inspect first?",
        "rubric_expectations": [
            "Check training class distribution and baseline class ratios",
            "Investigate target leakage in input features (e.g., mock interview score directly proxying readiness)",
            "Inspect decision threshold and predict_proba distribution",
            "Examine the confusion matrix and recall/precision per class rather than overall accuracy alone"
        ],
        "eval_dimensions": ["Root Cause Analysis", "Leakage Awareness", "Diagnostic Order", "Metric Rigor"]
    },
    "random_forest_transfer": {
        "scenario_id": "SCEN-02",
        "title": "Skill Transfer: Small Sample Size Adaptation",
        "domain": "Machine Learning",
        "prompt": "Scenario: Suppose you are tasked with adapting your readiness model for an executive leadership track where only 85 total candidate records exist instead of 60,000. How would you modify your validation methodology, feature selection, and algorithm choice under this extreme constraint?",
        "rubric_expectations": [
            "Replace simple train/test split with Stratified K-Fold or Leave-One-Out Cross-Validation",
            "Reduce tree depth and ensemble size to prevent severe overfitting",
            "Perform aggressive dimensionality reduction or use simpler linear/regularized models",
            "Acknowledge increased variance and confidence interval reporting"
        ],
        "eval_dimensions": ["Constraint Adaptation", "Cross-Validation Rigor", "Overfitting Prevention", "Alternative Models"]
    },
    "general_backend_scenario": {
        "scenario_id": "SCEN-03",
        "title": "System Architecture: Sudden Traffic Spike & Database Contention",
        "domain": "Backend Engineering",
        "prompt": "Scenario: Your backend service experiences a sudden 10x surge in concurrent requests during placement week, causing database connection pool exhaustion and high API response latencies. What immediate mitigation and long-term architectural refactor would you implement?",
        "rubric_expectations": [
            "Immediate connection pool throttling and query timeouts",
            "Caching frequently read readiness reports with Redis or in-memory LRU",
            "Read-replicas or database connection pooling proxy (e.g., PgBouncer)",
            "Asynchronous processing via message queue for heavy evaluation tasks"
        ],
        "eval_dimensions": ["Immediate Triage", "Caching Strategy", "Database Resilience", "Architectural Scaling"]
    }
}

def get_scenario_for_claim(claim: Dict[str, Any]) -> Dict[str, Any]:
    claim_text = claim.get("source_text", "").lower()
    if "random forest" in claim_text or "readiness" in claim_text or "machine learning" in claim_text:
        return PRACTICAL_SCENARIOS["random_forest_failure"]
    else:
        return PRACTICAL_SCENARIOS["general_backend_scenario"]

def evaluate_scenario_response(scenario_id: str, candidate_response: str) -> Dict[str, Any]:
    scenario = None
    for s in PRACTICAL_SCENARIOS.values():
        if s["scenario_id"] == scenario_id:
            scenario = s
            break
    if not scenario:
        scenario = PRACTICAL_SCENARIOS["random_forest_failure"]

    trimmed = candidate_response.strip()
    words = trimmed.split()
    lower_ans = trimmed.lower()

    if not trimmed or len(words) < 5 or any(w in lower_ans for w in ["skip", "decline", "not sure", "pass"]):
        return {
            "scenario_id": scenario_id,
            "status": "Not Assessed",
            "score": 0.0,
            "evaluation_mode": "rubric_reasoning",
            "matched_expectations": [],
            "feedback": "Candidate declined or skipped this practical scenario. Recorded as Not Assessed per SRS guidelines.",
            "diagnostics_identified": 0
        }

    # Evaluate against rubric expectations
    matched = []
    for exp in scenario["rubric_expectations"]:
        key_terms = [w.lower() for w in exp.split() if len(w) > 4 and w.lower() not in ["would", "check", "inspect", "using", "rather", "instead", "input", "total"]]
        if sum(1 for kw in key_terms if kw in lower_ans) >= 2 or any(exp.lower() in lower_ans for exp in ["leakage", "confusion matrix", "distribution", "threshold", "k-fold", "cache", "redis", "pool", "connection"]):
            matched.append(exp)

    score = min(5.0, round((len(matched) / len(scenario["rubric_expectations"])) * 4.0 + (1.0 if len(words) >= 20 else 0.5), 1))

    if score >= 3.8:
        feedback = "Candidate demonstrated strong practical diagnostic reasoning, identifying key system points (e.g. data leakage, threshold calibration, and confusion matrix analysis)."
        status = "Supported"
    elif score >= 2.2:
        feedback = "Candidate provided plausible triage steps, but could benefit from more structured inspection of metrics and validation safeguards."
        status = "Partially Demonstrated"
    else:
        feedback = "Response lacked concrete diagnostic rigor or systematic verification steps."
        status = "Not Yet Demonstrated"

    return {
        "scenario_id": scenario_id,
        "status": status,
        "score": score,
        "evaluation_mode": "rubric_reasoning",
        "matched_expectations": matched,
        "feedback": feedback,
        "diagnostics_identified": len(matched)
    }
