"""
PrePilot 2.0 AI/NLP Service (FastAPI)
Implements Document Parsing, Claim Extraction, Evidence-Based Interview Engine,
Adaptive Follow-up, Practical Scenario Grading, and Next-Best-Practice Planning.
"""
import io
import os
import sys
from typing import Dict, Any, List, Optional, Literal
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from parser import parse_resume_bytes
from claims import extract_structured_claims
from role_matcher import match_claims_to_role, STANDARD_ROLE_PROFILES
from interview_engine import (
    generate_initial_question,
    generate_interview_question,
    generate_adaptive_follow_up
)
from evaluator import evaluate_candidate_answer
from scenarios import get_scenario_for_claim, evaluate_scenario_response, PRACTICAL_SCENARIOS
from planner import generate_improvement_plan

app = FastAPI(
    title="PrePilot 2.0 AI Intelligence Engine",
    description="Evidence-based career readiness intelligence platform API complying with SRS v2.0.",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ----------------- Data Models -----------------
class ClaimItem(BaseModel):
    claim_id: str
    source_text: str
    claim_type: str
    related_skill: str
    source_section: Optional[str] = "General"
    source_reference: Optional[str] = ""
    extraction_confidence: Optional[float] = 0.90
    assessment_status: Optional[str] = "Not Assessed"
    ownership_type: Optional[str] = "team"
    personal_contribution: Optional[str] = ""
    technologies_used: Optional[List[str]] = []
    candidate_confirmed: Optional[bool] = False

class MatchRolePayload(BaseModel):
    claims: List[Dict[str, Any]]
    role_key: str = "aiml"
    custom_jd: Optional[str] = ""

class QuestionPayload(BaseModel):
    claim: Dict[str, Any]
    sequence_no: Optional[int] = 1

class InterviewQuestionPayload(BaseModel):
    interview_type: Literal[
        "technical_fundamentals",
        "resume_project",
        "role_specific",
        "scenario_problem_solving"
    ]
    role_title: str = Field(min_length=1, max_length=200)
    role_key: str = Field(min_length=1, max_length=64)
    custom_jd: str = Field(default="", max_length=10000)
    sequence_no: int = Field(ge=1, le=15)
    claims: List[Dict[str, Any]] = Field(default_factory=list, max_length=100)
    requirements: List[Dict[str, Any]] = Field(default_factory=list, max_length=100)
    previous_questions: List[str] = Field(default_factory=list, max_length=15)

class EvaluateAnswerPayload(BaseModel):
    question: Dict[str, Any]
    candidate_answer: str = Field(max_length=10000)
    claim: Dict[str, Any] = Field(default_factory=dict)
    skipped: bool = False
    next_sequence_no: Optional[int] = 2
    previous_questions: List[str] = Field(default_factory=list, max_length=15)

class EvaluateScenarioPayload(BaseModel):
    scenario_id: str
    candidate_response: str

class ReportPayload(BaseModel):
    candidate_name: str = "Candidate"
    target_role: str = "AI/ML Engineer"
    claims: List[Dict[str, Any]]
    role_mapping: Dict[str, Any]
    practical_result: Optional[Dict[str, Any]] = None
    transcript: Optional[List[Dict[str, Any]]] = []

# ----------------- Endpoints -----------------

@app.get("/")
@app.get("/api/health")
def health():
    return {
        "status": "online",
        "service": "PrePilot 2.0 AI/NLP Backend",
        "version": "2.0.0",
        "srs_compliance": "SRS v2.0 Proposed Redesign",
        "supported_roles": list(STANDARD_ROLE_PROFILES.keys()),
        "ai_engine": "Deterministic Rubric & Grounded AI State Machine",
        "demo_mode": "Enabled (SRS Appendix A Synthetic Flow ready)"
    }

@app.post("/api/parse-resume")
async def parse_resume(file: UploadFile = File(...)):
    try:
        content = await file.read()
        filename = file.filename or "resume.pdf"
        result = parse_resume_bytes(content, filename)
        if not result.get("success", False):
            return {
                "success": False,
                "error": result.get("message", "Unable to extract text."),
                "error_type": result.get("error_type", "parsing_error")
            }
        return result
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Unexpected parsing error: {str(e)}")

@app.post("/api/extract-claims")
def extract_claims(payload: Dict[str, Any] = Body(...)):
    parsed_resume = payload.get("parsed_resume", {})
    claims = extract_structured_claims(parsed_resume)
    return {
        "success": True,
        "total_claims": len(claims),
        "claims": claims
    }

@app.post("/api/match-role")
def match_role(payload: MatchRolePayload):
    try:
        mapping = match_claims_to_role(payload.claims, payload.role_key, payload.custom_jd or "")
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    return {
        "success": True,
        "mapping": mapping
    }

@app.post("/api/generate-question")
def generate_question(payload: QuestionPayload):
    q = generate_initial_question(payload.claim, payload.sequence_no or 1)
    return {
        "success": True,
        "question": q
    }

@app.post("/api/generate-interview-question")
def generate_interview_question_endpoint(payload: InterviewQuestionPayload):
    try:
        question = generate_interview_question({
            "interview_type": payload.interview_type,
            "role_title": payload.role_title,
            "role_key": payload.role_key,
            "custom_jd": payload.custom_jd,
            "sequence_no": payload.sequence_no,
            "claims": payload.claims,
            "requirements": payload.requirements,
            "previous_questions": payload.previous_questions
        })
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    return {"success": True, "question": question}

@app.post("/api/evaluate-answer")
def evaluate_answer(payload: EvaluateAnswerPayload):
    if not payload.skipped and not payload.candidate_answer.strip():
        raise HTTPException(status_code=400, detail="Enter an answer or explicitly skip the question.")
    evaluation = evaluate_candidate_answer(
        payload.question,
        payload.candidate_answer,
        payload.claim,
        skipped=payload.skipped
    )

    # Generate follow-up adaptively based on evaluation
    follow_up = None
    if not payload.skipped:
        follow_up = generate_adaptive_follow_up(
            payload.question,
            payload.candidate_answer,
            evaluation,
            payload.claim,
            payload.next_sequence_no or 2,
            payload.previous_questions
        )

    return {
        "success": True,
        "evaluation": evaluation,
        "follow_up_question": follow_up
    }

@app.post("/api/generate-scenario")
def generate_scenario(payload: Dict[str, Any] = Body(...)):
    claim = payload.get("claim", {})
    scenario = get_scenario_for_claim(claim)
    return {
        "success": True,
        "scenario": scenario
    }

@app.post("/api/evaluate-scenario")
def evaluate_scenario(payload: EvaluateScenarioPayload):
    result = evaluate_scenario_response(payload.scenario_id, payload.candidate_response)
    return {
        "success": True,
        "result": result
    }

@app.post("/api/generate-report")
def generate_report(payload: ReportPayload):
    claims = payload.claims
    supported = [c for c in claims if c.get("assessment_status") == "Supported"]
    partial = [c for c in claims if c.get("assessment_status") == "Partially Demonstrated"]
    not_yet = [c for c in claims if c.get("assessment_status") == "Not Yet Demonstrated"]
    not_assessed = [c for c in claims if c.get("assessment_status") == "Not Assessed"]

    total = len(claims) if claims else 1
    coverage_pct = round(((len(supported) + len(partial) + len(not_yet)) / total) * 100, 1)

    return {
        "success": True,
        "report": {
            "candidate_name": payload.candidate_name,
            "target_role": payload.target_role,
            "summary": {
                "total_claims": len(claims),
                "supported": len(supported),
                "partially_demonstrated": len(partial),
                "not_yet_demonstrated": len(not_yet),
                "not_assessed": len(not_assessed),
                "evidence_coverage_percent": coverage_pct
            },
            "claims": claims,
            "role_mapping": payload.role_mapping,
            "practical_scenario_result": payload.practical_result,
            "transcript": payload.transcript,
            "evaluation_notice": "PrePilot 2.0 provides formative feedback to help candidates demonstrate their claimed knowledge. It does NOT serve as an automated hiring decision engine or employability probability predictor."
        }
    }

@app.post("/api/generate-plan")
def generate_plan(payload: Dict[str, Any] = Body(...)):
    claims = payload.get("claims", [])
    role_mapping = payload.get("role_mapping", {})
    practical_result = payload.get("practical_result", {})

    plan = generate_improvement_plan(claims, role_mapping, practical_result)
    return {
        "success": True,
        "total_actions": len(plan),
        "plan": plan
    }

@app.get("/api/demo-session")
def get_demo_session():
    """
    Returns synthetic sample candidate data per SRS Appendix A:
    'Built a student interview-readiness prediction model using Random Forest.'
    Allows instant one-click demonstration of the complete end-to-end PrePilot 2.0 loop!
    """
    sample_claims = [
        {
            "claim_id": "CLM-001",
            "source_text": "Built a student interview-readiness prediction model using Random Forest with Scikit-Learn.",
            "claim_type": "Project",
            "related_skill": "Machine Learning",
            "source_section": "Projects",
            "source_reference": "Projects > Student Readiness Predictor",
            "extraction_confidence": 0.96,
            "assessment_status": "Not Assessed",
            "ownership_type": "team",
            "personal_contribution": "Responsible for dataset preprocessing, training the Random Forest baseline in Scikit-Learn, and evaluating precision/recall.",
            "technologies_used": ["Python", "Scikit-Learn", "Pandas", "Random Forest"],
            "candidate_confirmed": True
        },
        {
            "claim_id": "CLM-002",
            "source_text": "Achieved 92.89% classification accuracy on a 60,000-record student benchmark dataset.",
            "claim_type": "Metric",
            "related_skill": "Machine Learning",
            "source_section": "Projects",
            "source_reference": "Projects > Performance Metric",
            "extraction_confidence": 0.94,
            "assessment_status": "Not Assessed",
            "ownership_type": "team",
            "personal_contribution": "Evaluated model test set on 12,000 held-out rows.",
            "technologies_used": ["Scikit-Learn", "Metrics"],
            "candidate_confirmed": True
        },
        {
            "claim_id": "CLM-003",
            "source_text": "Designed RESTful inference server in Python exposing /api/predict with CORS handling.",
            "claim_type": "Skill",
            "related_skill": "Backend Engineering",
            "source_section": "Projects",
            "source_reference": "Projects > API Pipeline",
            "extraction_confidence": 0.91,
            "assessment_status": "Not Assessed",
            "ownership_type": "individual",
            "personal_contribution": "Implemented Python HTTP API server and JSON request validation.",
            "technologies_used": ["Python", "HTTP Server", "JSON"],
            "candidate_confirmed": True
        },
        {
            "claim_id": "CLM-004",
            "source_text": "Proficiency in Data Structures, SQL Database indexing, and Git version control.",
            "claim_type": "Skill",
            "related_skill": "Data Structures & Algorithms",
            "source_section": "Skills",
            "source_reference": "Skills > Core Technical",
            "extraction_confidence": 0.95,
            "assessment_status": "Not Assessed",
            "ownership_type": "individual",
            "personal_contribution": "Coursework and competitive programming practice.",
            "technologies_used": ["SQL", "Git", "DSA"],
            "candidate_confirmed": True
        }
    ]

    mapping = match_claims_to_role(sample_claims, "aiml")
    initial_q = generate_initial_question(sample_claims[0], 1)
    scenario = get_scenario_for_claim(sample_claims[0])

    return {
        "candidate": {
            "name": "Khushboo Kaushik (Synthetic Demo Candidate)",
            "degree": "B.Tech CSE (AI & ML)",
            "university": "GLA University, Greater Noida",
            "target_role": "AI/ML Engineer"
        },
        "claims": sample_claims,
        "role_mapping": mapping,
        "initial_question": initial_q,
        "scenario": scenario,
        "sample_good_answer": "My model predicts student interview readiness category across four tiers (Excellent, Good, Average, Poor) based on academic CGPA, DSA problem-solving volume, and mock interview communication scores. One primary feature is 'dsa_score', which reflects foundational algorithmic problem-solving ability.",
        "sample_good_followup_answer": "In our team project, I personally implemented the data cleaning pipeline in Pandas, engineered the composite metric features, and configured the Random Forest Classifier with 100 estimators using Scikit-Learn. My teammate built the initial frontend dashboard layout.",
        "sample_scenario_answer": "If 98% of candidates are predicted as Ready, I would first inspect target leakage—specifically checking whether a feature such as mock interview rating or final grade directly leaked the readiness label into the training set. Next, I would examine class distribution in the dataset, inspect the confusion matrix for extreme false positives, and adjust the decision threshold rather than relying solely on overall accuracy."
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=os.environ.get(
            "HOST",
            "0.0.0.0" if os.environ.get("NODE_ENV") == "production" else "127.0.0.1"
        ),
        port=int(os.environ.get("PORT", "8000")),
        reload=False
    )
