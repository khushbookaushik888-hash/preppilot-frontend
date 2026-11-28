"""
Deterministic interview question generation grounded in saved role requirements and confirmed claims.
"""
import re
from typing import Any, Dict, List, Optional

INTERVIEW_TYPES = {
    "technical_fundamentals",
    "resume_project",
    "role_specific",
    "scenario_problem_solving"
}

QUESTION_STAGES = (
    "Conceptual understanding",
    "Practical application",
    "Personal contribution",
    "Trade-offs and decisions",
    "Failure and recovery",
    "Skill transfer",
)
TYPE_STAGES = {
    "technical_fundamentals": (
        "Conceptual understanding",
        "Practical application",
        "Trade-offs and decisions",
        "Failure and recovery",
        "Skill transfer"
    ),
    "resume_project": QUESTION_STAGES,
    "role_specific": QUESTION_STAGES,
    "scenario_problem_solving": (
        "Conceptual understanding",
        "Practical application",
        "Trade-offs and decisions",
        "Failure and recovery",
        "Skill transfer"
    )
}

QUESTION_VARIANTS = {
    "Conceptual understanding": (
        "Explain the core ideas behind {topic} and how they relate to this role.",
        "What principles of {topic} would you rely on here, and why?",
        "How would you explain {topic} to a teammate who has not used it before?"
    ),
    "Practical application": (
        "Describe how you would apply {topic} to a concrete task in this role.",
        "What steps would you take to use {topic} to solve a relevant engineering problem?",
        "How would you put {topic} into practice, and how would you check the result?"
    ),
    "Personal contribution": (
        "Your confirmed resume claim says “{claim}”. Which parts did you personally implement, and which were done by others or provided by tools?",
        "For the confirmed claim “{claim}”, explain your individual contribution and how you understand the underlying implementation.",
        "What did you personally build or decide for “{claim}”, and what technical details can you explain?"
    ),
    "Trade-offs and decisions": (
        "What alternatives could address {topic}, and how would you compare their trade-offs?",
        "If you had to choose an approach for {topic}, what factors and alternatives would guide your decision?",
        "Describe a decision involving {topic}: what options would you consider, and what would change your choice?"
    ),
    "Failure and recovery": (
        "If a solution involving {topic} failed unexpectedly, how would you investigate and recover?",
        "What edge case could affect {topic}, and how would you detect and address it?",
        "How would you diagnose a production issue related to {topic} without assuming its cause?"
    ),
    "Skill transfer": (
        "How would you adapt your approach to {topic} if the data or system constraints changed?",
        "What would you change about your approach to {topic} for a different use case?",
        "How could you transfer the principles of {topic} to a new problem in this role?"
    )
}


def _normalize_question(text: str) -> str:
    return re.sub(r"\W+", " ", text.lower()).strip()


def generate_initial_question(claim: Dict[str, Any], sequence_no: int = 1) -> Dict[str, Any]:
    """Compatibility helper for the existing single-question endpoint."""
    claim_text = str(claim.get("source_text") or "").strip()
    skill = str(claim.get("related_skill") or "the selected technical skill")
    if claim_text:
        question_text = (
            f"Your resume claim says “{claim_text}”. "
            "What did you personally contribute, and how does the implementation work?"
        )
        question_type = "Resume and contribution"
    else:
        question_text = f"How would you explain and apply {skill} in a practical task?"
        question_type = "Technical fundamentals"
    return {
        "question_id": f"Q-{sequence_no:02d}",
        "sequence_no": sequence_no,
        "claim_id": claim.get("claim_id"),
        "requirement_id": None,
        "question_type": question_type,
        "question_text": question_text,
        "assessment_purpose": "Explore understanding and personal contribution.",
        "claim_context": claim_text or None,
        "is_follow_up": False
    }


def generate_interview_question(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Create one distinct question from the selected role and current confirmed evidence."""
    interview_type = payload.get("interview_type")
    if interview_type not in INTERVIEW_TYPES:
        raise ValueError("Choose a supported interview type.")
    sequence_no = payload.get("sequence_no", 1)
    if not isinstance(sequence_no, int) or not 1 <= sequence_no <= 15:
        raise ValueError("Question sequence must be between 1 and 15.")

    claims = [
        claim for claim in payload.get("claims", [])
        if isinstance(claim, dict) and claim.get("candidate_confirmed") is True
    ]
    requirements = [
        requirement for requirement in payload.get("requirements", [])
        if isinstance(requirement, dict)
        and isinstance(requirement.get("text"), str)
        and requirement.get("text").strip()
    ]
    prior_questions = {
        _normalize_question(text)
        for text in payload.get("previous_questions", [])
        if isinstance(text, str)
    }

    requirement = requirements[(sequence_no - 1) % len(requirements)] if requirements else {}
    supported_claim_ids = requirement.get("supporting_claims", [])
    related_claims = [claim for claim in claims if claim.get("claim_id") in supported_claim_ids]
    projects = [claim for claim in claims if str(claim.get("claim_type", "")).lower() == "project"]
    claim_pool = related_claims or projects or claims
    claim = claim_pool[(sequence_no - 1) % len(claim_pool)] if claim_pool else {}

    role_title = str(payload.get("role_title") or "the selected role").strip()
    requirement_text = str(requirement.get("text") or "").strip()
    claim_text = str(claim.get("source_text") or "").strip()
    topic = requirement_text or str(
        requirement.get("skill_tag")
        or claim.get("related_skill")
        or role_title
    ).strip()

    type_stages = TYPE_STAGES[interview_type]
    stage = type_stages[(sequence_no - 1) % len(type_stages)]
    variant_start = ((sequence_no - 1) // len(type_stages)) % 3
    variants = QUESTION_VARIANTS[stage]
    if stage == "Personal contribution" and not claim_text:
        variants = (
            "For the requirement “{topic}”, what relevant work, if any, have you personally completed?",
            "How would you distinguish experience you already have from new learning needed for “{topic}”?",
            "What part of “{topic}” could you explain from your own experience, and what would you need to practice?"
        )
    question_text = None
    for offset in range(len(variants)):
        variant = variants[(variant_start + offset) % len(variants)]
        candidate = variant.format(
            topic=topic,
            claim=claim_text or f"a requirement for {role_title}"
        )
        if interview_type == "resume_project" and claim_text and stage != "Personal contribution":
            candidate = (
                f"Regarding your confirmed resume claim “{claim_text}”, "
                f"{candidate[0].lower()}{candidate[1:]}"
            )
        elif interview_type == "scenario_problem_solving":
            candidate = (
                f"Scenario for the {role_title} role, focusing on {topic}: "
                f"{candidate[0].lower()}{candidate[1:]}"
            )
        elif interview_type == "role_specific":
            candidate = f"For the {role_title} role, {candidate[0].lower()}{candidate[1:]}"
        if _normalize_question(candidate) not in prior_questions:
            question_text = candidate
            break
    if question_text is None:
        raise ValueError("No distinct interview question could be generated for this session.")

    if interview_type == "scenario_problem_solving":
        question_type = "Scenario and problem-solving"
    elif stage == "Personal contribution":
        question_type = "Personal contribution"
    elif stage == "Trade-offs and decisions":
        question_type = "Trade-offs and decisions"
    elif stage == "Failure and recovery":
        question_type = "Failure and recovery"
    elif stage == "Practical application":
        question_type = "Practical application"
    elif interview_type == "technical_fundamentals":
        question_type = "Technical fundamentals"
    elif interview_type == "resume_project":
        question_type = "Resume and project"
    else:
        question_type = "Role-specific"

    return {
        "question_id": f"Q-{sequence_no:02d}",
        "sequence_no": sequence_no,
        "claim_id": claim.get("claim_id") or None,
        "requirement_id": requirement.get("requirement_id") or None,
        "requirement_text": requirement_text or None,
        "question_type": question_type,
        "question_text": question_text,
        "assessment_purpose": f"Explore {stage.lower()} using the selected role and saved evidence.",
        "claim_context": claim_text or None,
        "is_follow_up": False
    }


def generate_adaptive_follow_up(
    current_question: Dict[str, Any],
    candidate_answer: str,
    evaluation_result: Dict[str, Any],
    claim: Dict[str, Any],
    sequence_no: int,
    prior_questions: Optional[List[str]] = None
) -> Optional[Dict[str, Any]]:
    """Return at most one follow-up when an answer points to a useful clarification."""
    if (
        not candidate_answer.strip()
        or current_question.get("is_follow_up")
        or evaluation_result.get("status") == "Not Assessed"
    ):
        return None

    breakdown = evaluation_result.get("rubric_breakdown", {})
    skill = str(claim.get("related_skill") or current_question.get("requirement_text") or "this topic")
    source_text = claim.get("source_text")
    if breakdown.get("specificity", {}).get("status") != "Demonstrated":
        question_type = "Specificity follow-up"
        question_text = f"What concrete example, tool, or step can you add to clarify your answer about {skill}?"
    elif breakdown.get("reasoning", {}).get("status") != "Demonstrated":
        question_type = "Reasoning follow-up"
        question_text = f"What alternative approach to {skill} would you consider, and what trade-off would matter most?"
    elif source_text and breakdown.get("application", {}).get("status") != "Demonstrated":
        question_type = "Contribution follow-up"
        question_text = f"For your confirmed claim “{source_text}”, what part did you personally implement or decide?"
    else:
        question_type = "Verification follow-up"
        question_text = f"How would you verify that your approach to {skill} worked as intended?"

    seen = {_normalize_question(text) for text in (prior_questions or []) if isinstance(text, str)}
    if _normalize_question(question_text) in seen:
        return None
    return {
        "question_id": f"Q-{sequence_no:02d}",
        "sequence_no": sequence_no,
        "claim_id": claim.get("claim_id") or current_question.get("claim_id"),
        "requirement_id": current_question.get("requirement_id"),
        "requirement_text": current_question.get("requirement_text"),
        "question_type": question_type,
        "question_text": question_text,
        "assessment_purpose": "Clarify an area signaled by the preceding answer.",
        "claim_context": source_text or current_question.get("claim_context"),
        "is_follow_up": True
    }
