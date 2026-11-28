"""
Automated Unit Tests for PrePilot 2.0 AI/NLP Backend
"""
import io
import sys
from pathlib import Path

# Add current dir to path
sys.path.insert(0, str(Path(__file__).resolve().parent))

import fitz
from docx import Document
from claims import extract_structured_claims
from parser import parse_resume_bytes
from role_matcher import match_claims_to_role
from interview_engine import (
    generate_initial_question,
    generate_interview_question,
    generate_adaptive_follow_up
)
from evaluator import evaluate_candidate_answer
from scenarios import get_scenario_for_claim, evaluate_scenario_response
from planner import generate_improvement_plan

def test_full_ai_pipeline():
    print("[0] Testing Resume Parsing...")
    pdf = fitz.open()
    pdf.new_page().insert_text(
        (72, 72),
        "Projects\nBuilt a data processing service that validates and stores candidate records."
    )
    parsed_pdf = parse_resume_bytes(pdf.tobytes(), "resume.pdf")
    pdf.close()
    assert parsed_pdf["success"] is True
    assert "data processing service" in parsed_pdf["raw_text"]

    docx = Document()
    docx.add_paragraph("Projects")
    docx.add_paragraph("Built a document processing service with Python.")
    docx_buffer = io.BytesIO()
    docx.save(docx_buffer)
    parsed_docx = parse_resume_bytes(docx_buffer.getvalue(), "resume.docx")
    assert parsed_docx["success"] is True
    assert "document processing service" in parsed_docx["raw_text"]

    try:
        parse_resume_bytes(b"not a PDF", "broken.pdf")
    except ValueError:
        pass
    else:
        raise AssertionError("Corrupt PDFs should return a parsing error.")
    print("    Valid PDF/DOCX parsing and corrupted PDF handling verified.")

    print("[1] Testing Claims Extraction...")
    mock_parsed_resume = {
        "raw_text": "Experienced in Python, Machine Learning, and building Random Forest models.",
        "sections": {
            "projects": "Student Readiness Prediction Model\nBuilt a student interview-readiness prediction model using Random Forest with Scikit-Learn. Achieved 92.89% classification accuracy.",
            "skills": "Python, Scikit-Learn, SQL, Data Structures & Algorithms"
        }
    }
    claims = extract_structured_claims(mock_parsed_resume)
    assert len(claims) >= 2, f"Expected at least 2 claims, got {len(claims)}"
    assert any("Random Forest" in c["source_text"] for c in claims)
    assert all(c["candidate_confirmed"] is False for c in claims)
    assert extract_structured_claims({
        "raw_text": "An unstructured resume paragraph with no recognized claims.",
        "sections": {}
    }) == []
    print(f"    Claims extracted: {len(claims)} claims verified.")

    print("[2] Testing Role Matching...")
    confirmed_claims = [
        {**claim, "candidate_confirmed": True, "ownership_type": "individual"}
        for claim in claims
    ]
    mapping = match_claims_to_role(confirmed_claims, "aiml")
    summary = mapping["summary"]
    assert summary["matched"] >= 1, "Expected at least 1 matched requirement"
    print(f"    Role matching verified: {summary['matched']} matched, {summary['not_yet_evidenced']} not yet evidenced.")

    print("[3] Testing Question Generation...")
    q1 = generate_initial_question(claims[0], 1)
    assert "question_text" in q1
    assert q1["question_id"] == "Q-01"
    print(f"    Initial question verified: {q1['question_text'][:60]}...")

    print("[4] Testing Answer Evaluation (5 Rubric Dimensions)...")
    ans = "My model predicts student readiness class using features like CGPA, DSA score, and mock interview ratings. We trained using Scikit-Learn with 100 estimators and handled missing values using median imputation."
    eval_res = evaluate_candidate_answer(q1, ans, claims[0])
    assert eval_res["status"] in [
        "Demonstrated",
        "Partially Demonstrated",
        "Not Yet Demonstrated"
    ]
    assert "relevance" in eval_res["rubric_breakdown"]
    assert "composite_score" not in eval_res
    print(f"    Evaluation verified: Status={eval_res['status']} (rule-based, no score)")

    print("[5] Testing Adaptive Follow-up Generation...")
    follow_up = generate_adaptive_follow_up(q1, ans, eval_res, claims[0], 2)
    assert follow_up["is_follow_up"] is True
    assert follow_up["sequence_no"] == 2
    print(f"    Follow-up verified: {follow_up['question_type']} -> {follow_up['question_text'][:60]}...")

    print("[6] Testing Skip / Decline Handling...")
    skip_eval = evaluate_candidate_answer(q1, "", claims[0], skipped=True)
    assert skip_eval["status"] == "Not Assessed"
    assert all(
        dimension["status"] == "Not Assessed"
        for dimension in skip_eval["rubric_breakdown"].values()
    )
    print(f"    Skip handling verified: Status={skip_eval['status']}")

    print("[7] Testing Practical Scenario & Rubric Evaluation...")
    scenario = get_scenario_for_claim(claims[0])
    scen_eval = evaluate_scenario_response(
        scenario["scenario_id"],
        "I would check for target leakage first, then inspect the confusion matrix and adjust classification threshold."
    )
    assert scen_eval["score"] >= 2.0
    print(f"    Practical scenario verified: Score={scen_eval['score']}/5.0, Status={scen_eval['status']}")

    print("[8] Testing Improvement Planner...")
    claims[0]["assessment_status"] = "Partially Demonstrated"
    claims[0]["candidate_confirmed"] = True
    plan = generate_improvement_plan(claims, mapping, scen_eval)
    assert len(plan) >= 1
    assert "measurable_completion_condition" in plan[0]
    print(f"    Improvement plan verified: {len(plan)} prioritized actions generated.")

    print("\nALL AI/NLP PIPELINE TESTS PASSED SUCCESSFULLY!")

def test_role_matching_uses_confirmed_claims_and_jd_requirements():
    claims = [
        {
            "claim_id": "confirmed-python",
            "source_text": "Built Python APIs and automated tests for a data processing service.",
            "related_skill": "Python",
            "technologies_used": ["Python", "FastAPI"],
            "candidate_confirmed": True,
            "ownership_type": "individual"
        },
        {
            "claim_id": "unconfirmed-react",
            "source_text": "Built React interfaces and responsive web pages.",
            "related_skill": "Web Development",
            "technologies_used": ["React"],
            "candidate_confirmed": False
        }
    ]
    custom_jd = (
        "Build Python APIs with FastAPI and write automated tests. "
        "Collaborate with analysts to document data quality requirements. "
        "Build React interfaces and responsive web pages."
    )
    mapping = match_claims_to_role(claims, "python_dev", custom_jd)
    requirements = mapping["mapped_requirements"]
    custom_requirements = [
        requirement for requirement in requirements
        if requirement["requirement_id"].startswith("REQ-CUST-")
    ]

    assert len(custom_requirements) == 3
    assert custom_requirements[0]["text"] == "Build Python APIs with FastAPI and write automated tests."
    assert custom_requirements[0]["status"] == "Matched"
    assert custom_requirements[0]["supporting_claims"] == ["confirmed-python"]
    assert custom_requirements[2]["status"] == "Not Yet Evidenced"
    assert "unconfirmed-react" not in str(requirements)

    clarification_mapping = match_claims_to_role([{
        **claims[0],
        "ownership_type": "team",
        "personal_contribution": ""
    }], "python_dev")
    assert clarification_mapping["mapped_requirements"][0]["status"] == "Needs Clarification"

    try:
        match_claims_to_role(claims, "unknown-role")
    except ValueError:
        pass
    else:
        raise AssertionError("Unknown role keys must be rejected.")

    print("Confirmed-claim filtering, custom JD requirement extraction, and clarification status verified.")


def test_adaptive_interview_generation_evaluation_and_skip():
    confirmed = {
        "claim_id": "claim-interview-1",
        "source_text": "Built a Python API with automated tests for document processing.",
        "claim_type": "Project",
        "related_skill": "Python API development",
        "candidate_confirmed": True,
        "ownership_type": "team"
    }
    requirement = {
        "requirement_id": "requirement-interview-1",
        "text": "Build Python APIs and validate request data.",
        "skill_tag": "Backend Engineering",
        "supporting_claims": ["claim-interview-1"]
    }
    payload = {
        "interview_type": "resume_project",
        "role_title": "Python Developer",
        "role_key": "python_dev",
        "custom_jd": "Build Python APIs and validate request data.",
        "sequence_no": 3,
        "claims": [
            confirmed,
            {
                "claim_id": "unconfirmed-secret",
                "source_text": "Unconfirmed claim must never appear in a question.",
                "candidate_confirmed": False
            }
        ],
        "requirements": [requirement],
        "previous_questions": []
    }
    question = generate_interview_question(payload)
    assert question["claim_id"] == confirmed["claim_id"]
    assert "Built a Python API" in question["question_text"]
    assert "unconfirmed-secret" not in str(question)
    assert "personally" in question["question_text"].lower()

    next_question = generate_interview_question({
        **payload,
        "sequence_no": 8,
        "previous_questions": [question["question_text"]]
    })
    assert next_question["question_text"] != question["question_text"]

    no_evidence_question = generate_interview_question({
        **payload,
        "sequence_no": 3,
        "claims": [payload["claims"][1]],
        "previous_questions": []
    })
    assert no_evidence_question["claim_id"] is None
    assert "Unconfirmed claim" not in no_evidence_question["question_text"]

    answer = (
        "I implemented a Python API endpoint and validated each request with a schema. "
        "I added tests for missing fields because malformed input otherwise reached the service. "
        "For example, I used FastAPI validation and checked the response in automated tests."
    )
    evaluation = evaluate_candidate_answer(question, answer, confirmed)
    assert evaluation["status"] in {
        "Demonstrated",
        "Partially Demonstrated",
        "Not Yet Demonstrated"
    }
    assert set(evaluation["rubric_breakdown"]) == {
        "relevance",
        "conceptual_correctness",
        "reasoning",
        "specificity",
        "application"
    }
    assert all(
        item["status"] in {
            "Demonstrated",
            "Partially Demonstrated",
            "Not Yet Demonstrated",
            "Not Assessed"
        }
        for item in evaluation["rubric_breakdown"].values()
    )
    assert "score" not in evaluation and "evaluator_confidence" not in evaluation
    assert evaluation["evidence_excerpt"] in answer
    assert "cannot be independently verified" in evaluation["accuracy_note"]
    follow_up = generate_adaptive_follow_up(
        question, answer, evaluation, confirmed, 4, [question["question_text"]]
    )
    assert follow_up is not None
    assert follow_up["is_follow_up"] is True
    assert generate_adaptive_follow_up(
        follow_up, answer, evaluation, confirmed, 5, [question["question_text"]]
    ) is None

    skipped = evaluate_candidate_answer(question, "", confirmed, skipped=True)
    assert skipped["status"] == "Not Assessed"
    assert all(
        item["status"] == "Not Assessed"
        for item in skipped["rubric_breakdown"].values()
    )
    assert generate_adaptive_follow_up(question, "", skipped, confirmed, 4) is None
    print("Adaptive questions, confirmed-claim grounding, rule-based feedback, and non-penalized skips verified.")

def test_planner_requires_candidate_evidence():
    assert generate_improvement_plan([], {}, None) == []
    assert generate_improvement_plan([{
        "claim_id": "unconfirmed",
        "candidate_confirmed": False,
        "assessment_status": "Not Yet Demonstrated",
        "related_skill": "Python"
    }], {}, None) == []

    confirmed_claim = {
        "claim_id": "confirmed",
        "candidate_confirmed": True,
        "source_text": "Built a Python API and wrote automated tests.",
        "assessment_status": "Partially Demonstrated",
        "related_skill": "Python API development"
    }
    plan = generate_improvement_plan(
        [confirmed_claim],
        {
            "role_info": {"title": "Python Developer"},
            "mapped_requirements": [{
                "requirement_id": "REQ-01",
                "text": "Build production Python APIs.",
                "skill_tag": "Python APIs",
                "status": "Needs Clarification",
                "reason": "The confirmed claim needs clearer detail about the candidate's contribution.",
                "supporting_claims": ["confirmed"]
            }]
        },
        None
    )
    assert len(plan) == 2
    assert all(item.get("evidence") for item in plan)
    assert all(item["evidence"]["source"] in {
        "claim_assessment",
        "target_role_mapping"
    } for item in plan)
    print("Planner avoids generic fallback recommendations and grounds actions in confirmed evidence.")


if __name__ == "__main__":
    test_full_ai_pipeline()
    test_role_matching_uses_confirmed_claims_and_jd_requirements()
    test_adaptive_interview_generation_evaluation_and_skip()
    test_planner_requires_candidate_evidence()
