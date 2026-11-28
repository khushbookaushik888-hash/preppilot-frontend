"""
PrePilot 2.0 Next-Best-Practice Improvement Planner
Synthesizes interview evidence, role requirements, and prerequisites into an actionable learning plan.
"""
from typing import List, Dict, Any

def generate_improvement_plan(
    evaluated_claims: List[Dict[str, Any]],
    role_mapping: Dict[str, Any],
    practical_result: Dict[str, Any]
) -> List[Dict[str, Any]]:
    recommendations: List[Dict[str, Any]] = []
    rec_counter = 1

    # 1. Inspect Practical Result
    if practical_result and practical_result.get("score", 5.0) < 3.8:
        recommendations.append({
            "recommendation_id": f"REC-{rec_counter:02d}",
            "skill_tag": "Diagnostic & Failure Analysis",
            "priority": "High",
            "reason": "Practical scenario revealed opportunities to strengthen root-cause debugging under high-bias or degraded conditions.",
            "practice_task": "Instrument a confusion matrix plot and feature correlation heatmap for a classification pipeline; identify and remove a leaky proxy feature.",
            "expected_outcome": "Ability to quickly recognize target leakage and calibrate classification thresholds using ROC-AUC and precision-recall trade-offs.",
            "measurable_completion_condition": "Generate a script showing baseline vs. cleaned model performance across all 4 confusion matrix quadrants.",
            "evidence": {
                "source": "practical_scenario",
                "score": practical_result["score"],
                "evidence_count": practical_result.get("evidence_count")
            },
            "completion_status": "Pending"
        })
        rec_counter += 1

    # 2. Inspect Claim Gaps
    for claim in evaluated_claims:
        if claim.get("candidate_confirmed") is not True:
            continue
        status = claim.get("assessment_status", "")
        skill = claim.get("related_skill", "General")
        claim_text = claim.get("source_text", "")

        if status in ["Not Yet Demonstrated", "Partially Demonstrated"]:
            prio = "High" if status == "Not Yet Demonstrated" else "Medium"
            recommendations.append({
                "recommendation_id": f"REC-{rec_counter:02d}",
                "skill_tag": skill,
                "priority": prio,
                "reason": f"Interview probe for claim '{claim_text[:50]}...' indicated need for deeper architectural justification or concrete parameters.",
                "practice_task": f"Document a 1-page technical design note comparing {skill} with two alternative technologies, detailing latency, scalability, and memory trade-offs.",
                "expected_outcome": f"Clear verbal fluency and conceptual mastery when defending {skill} choices in technical rounds.",
                "measurable_completion_condition": f"Retake the '{skill}' claim interview probe and score Supported (>= 4.0/5.0).",
                "evidence": {
                    "source": "claim_assessment",
                    "claim_id": claim.get("claim_id"),
                    "assessment_status": status
                },
                "completion_status": "Pending"
            })
            rec_counter += 1
            if rec_counter > 5:
                break

    # 3. Inspect Role Requirements that are Not Yet Evidenced
    mapped_reqs = role_mapping.get("mapped_requirements", [])
    for req in mapped_reqs:
        if req.get("status") in ["Not Yet Evidenced", "Needs Clarification"]:
            recommendations.append({
                "recommendation_id": f"REC-{rec_counter:02d}",
                "skill_tag": req.get("skill_tag", "Core Engineering"),
                "priority": "Medium",
                "reason": req.get("reason") or f"Role requirement '{req.get('text')}' needs additional candidate evidence.",
                "practice_task": f"Build a focused mini-project or implement a verified code repository demonstrating {req.get('skill_tag')}.",
                "expected_outcome": f"Concrete evidence artifact to add to resume before interviewing for {role_mapping.get('role_info', {}).get('title', 'target role')}.",
                "measurable_completion_condition": f"Upload updated resume with verified claim for {req.get('skill_tag')}.",
                "evidence": {
                    "source": "target_role_mapping",
                    "requirement_id": req.get("requirement_id"),
                    "requirement_status": req.get("status"),
                    "supporting_claims": req.get("supporting_claims", [])
                },
                "completion_status": "Pending"
            })
            rec_counter += 1
            if rec_counter > 6:
                break

    return recommendations
