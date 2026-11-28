"""
Transparent rule-based feedback for interview answers; it does not verify factual correctness.
"""
import re
from typing import Any, Dict, List

DIMENSIONS = {
    "relevance": "Relevance",
    "conceptual_correctness": "Conceptual correctness",
    "reasoning": "Reasoning",
    "specificity": "Specificity",
    "application": "Practical application"
}

NOT_ASSESSED_DIMENSION = {
    "status": "Not Assessed",
    "evidence": "",
    "reason": "This question was skipped and was not evaluated."
}

STOP_WORDS = {
    "about", "after", "also", "and", "are", "because", "been", "before", "being",
    "could", "describe", "does", "during", "explain", "from", "give", "have", "here",
    "how", "into", "that", "their", "them", "then", "there", "these", "this", "through",
    "used", "using", "what", "when", "where", "which", "while", "with", "would", "your"
}

REASONING_CUES = (
    "because", "therefore", "trade-off", "tradeoff", "alternative", "compared with",
    "instead", "consequently", "so that", "as a result"
)
APPLICATION_CUES = (
    "i built", "i implemented", "i wrote", "i tested", "i configured", "i designed",
    "i debugged", "my contribution", "my role", "in my project", "we implemented",
    "we built", "we tested"
)
TECHNICAL_CUES = (
    "api", "database", "query", "function", "class", "component", "model", "test",
    "algorithm", "python", "javascript", "sql", "react", "fastapi", "express",
    "validation", "cache", "index", "schema", "feature", "metric", "error"
)


def _status(value: str) -> str:
    return value if value in {
        "Demonstrated",
        "Partially Demonstrated",
        "Not Yet Demonstrated",
        "Not Assessed"
    } else "Not Yet Demonstrated"


def _evidence_sentence(answer: str, terms: List[str]) -> str:
    for sentence in re.split(r"(?<=[.!?])\s+", answer.strip()):
        lowered = sentence.lower()
        if any(term in lowered for term in terms):
            return sentence[:300]
    return ""


def evaluate_candidate_answer(
    question: Dict[str, Any],
    candidate_answer: str,
    claim: Dict[str, Any],
    skipped: bool = False
) -> Dict[str, Any]:
    answer = candidate_answer.strip()
    if skipped or not answer:
        return {
            "status": "Not Assessed",
            "rubric_breakdown": {
                key: dict(NOT_ASSESSED_DIMENSION) for key in DIMENSIONS
            },
            "evidence_excerpt": "",
            "what_demonstrated": [],
            "what_incomplete": [],
            "what_was_correct": [],
            "accuracy_note": "No technical correctness is inferred from a skipped answer.",
            "concepts_to_revisit": [],
            "improvement_suggestion": "No improvement is inferred from a skipped question.",
            "example_structure": [],
            "rationale": "Skipped questions are recorded as Not Assessed and are not penalized.",
            "mode": "transparent_rule_based_rubric_v1",
            "evaluation_notice": (
                "This rule-based review detects text signals only; it cannot verify whether "
                "technical statements are factually correct."
            )
        }

    lowered = answer.lower()
    question_text = str(question.get("question_text") or "")
    claim_text = str(claim.get("source_text") or "")
    requirement_text = str(
        question.get("requirement_text")
        or question.get("claim_context")
        or claim.get("related_skill")
        or ""
    )
    topic_words = [
        word for word in re.findall(r"[a-zA-Z0-9+#.]+", f"{question_text} {requirement_text}")
        if len(word) >= 4 and word.lower() not in STOP_WORDS
    ]
    unique_topic_words = list(dict.fromkeys(word.lower() for word in topic_words))
    relevant_terms = [
        word for word in unique_topic_words
        if word in lowered
    ]
    if relevant_terms:
        relevance_status = "Demonstrated"
        relevance_reason = "The answer contains terms related to the question or saved requirement."
    elif len(answer.split()) >= 20:
        relevance_status = "Partially Demonstrated"
        relevance_reason = "The answer is detailed, but a clear link to the question terms was not detected."
    else:
        relevance_status = "Not Yet Demonstrated"
        relevance_reason = "The answer did not contain a clear text signal related to the question."

    explanation_cues = ("because", "means", "works by", "is used to", "allows", "so that", "in order to")
    conceptual_terms = list(dict.fromkeys(relevant_terms + [
        cue for cue in TECHNICAL_CUES if cue in lowered
    ]))
    conceptual_evidence = _evidence_sentence(answer, conceptual_terms)
    if len(answer.split()) >= 18 and conceptual_evidence and any(cue in lowered for cue in explanation_cues):
        conceptual_status = "Partially Demonstrated"
        conceptual_reason = (
            "The answer includes a topical explanation signal. Factual correctness is not verified."
        )
    elif conceptual_evidence:
        conceptual_status = "Partially Demonstrated"
        conceptual_reason = (
            "Related technical terms were detected, but the explanation needs more detail. "
            "Factual correctness is not verified."
        )
    else:
        conceptual_status = "Not Yet Demonstrated"
        conceptual_reason = "No clear explanation signal for the relevant concept was detected."

    reasoning_terms = [cue for cue in REASONING_CUES if cue in lowered]
    reasoning_evidence = _evidence_sentence(answer, reasoning_terms)
    if len(reasoning_terms) >= 2:
        reasoning_status = "Demonstrated"
        reasoning_reason = "The answer includes explicit causal or comparison language."
    elif reasoning_terms:
        reasoning_status = "Partially Demonstrated"
        reasoning_reason = "A reasoning cue was detected; explain alternatives or consequences in more depth."
    else:
        reasoning_status = "Not Yet Demonstrated"
        reasoning_reason = "No explicit rationale, alternative, or trade-off signal was detected."

    concrete_terms = [
        cue for cue in TECHNICAL_CUES if cue in lowered
    ]
    if re.search(r"\b\d+(?:\.\d+)?%?\b", lowered):
        concrete_terms.append("number")
    if any(cue in lowered for cue in ("for example", "for instance", "specifically")):
        concrete_terms.append("example")
    specificity_evidence = _evidence_sentence(answer, concrete_terms)
    if len(concrete_terms) >= 2 and len(answer.split()) >= 12:
        specificity_status = "Demonstrated"
        specificity_reason = "The answer contains concrete technical or example details."
    elif concrete_terms or len(answer.split()) >= 20:
        specificity_status = "Partially Demonstrated"
        specificity_reason = "Some detail is present; add a concrete step, tool, or example."
    else:
        specificity_status = "Not Yet Demonstrated"
        specificity_reason = "The response needs a concrete example, tool, or implementation detail."

    application_terms = [cue for cue in APPLICATION_CUES if cue in lowered]
    if application_terms:
        application_status = "Demonstrated"
        application_reason = "The answer explicitly describes personal or team implementation activity."
    elif len(answer.split()) >= 25 and any(
        verb in lowered for verb in ("implemented", "built", "configured", "tested", "used", "created")
    ):
        application_status = "Partially Demonstrated"
        application_reason = "An implementation action appears, but individual contribution needs clarity."
    else:
        application_status = "Not Yet Demonstrated"
        application_reason = "No clear practical or personal implementation signal was detected."

    raw_dimensions = {
        "relevance": (relevance_status, relevance_reason, _evidence_sentence(answer, relevant_terms)),
        "conceptual_correctness": (conceptual_status, conceptual_reason, conceptual_evidence),
        "reasoning": (reasoning_status, reasoning_reason, reasoning_evidence),
        "specificity": (specificity_status, specificity_reason, specificity_evidence),
        "application": (application_status, application_reason, _evidence_sentence(answer, application_terms))
    }
    breakdown = {
        key: {"status": _status(status), "evidence": evidence, "reason": reason}
        for key, (status, reason, evidence) in raw_dimensions.items()
    }
    if all(dimension["status"] == "Demonstrated" for dimension in breakdown.values()):
        overall_status = "Demonstrated"
    elif any(
        dimension["status"] in {"Demonstrated", "Partially Demonstrated"}
        for dimension in breakdown.values()
    ):
        overall_status = "Partially Demonstrated"
    else:
        overall_status = "Not Yet Demonstrated"

    demonstrated = [
        DIMENSIONS[key] for key, value in breakdown.items()
        if value["status"] in {"Demonstrated", "Partially Demonstrated"}
    ]
    incomplete = [
        DIMENSIONS[key] for key, value in breakdown.items()
        if value["status"] in {"Partially Demonstrated", "Not Yet Demonstrated"}
    ]
    concept = str(claim.get("related_skill") or requirement_text).strip()
    concepts_to_revisit = [concept] if concept and incomplete else []
    if "reasoning" in incomplete:
        suggestion = "Explain why you chose the approach, mention an alternative, and state a trade-off."
    elif "specificity" in incomplete:
        suggestion = "Add one concrete implementation step, tool, or example from the work."
    elif "Practical application" in incomplete:
        suggestion = "Separate your own contribution from team work and explain what you personally implemented."
    else:
        suggestion = "Organize the explanation around the concept, your evidence, and how you would verify the result."

    signal_count = len(demonstrated)
    return {
        "status": overall_status,
        "rubric_breakdown": breakdown,
        "evidence_excerpt": answer[:300],
        "what_demonstrated": demonstrated,
        "what_incomplete": incomplete,
        "what_was_correct": [],
        "accuracy_note": (
            "Factual correctness cannot be independently verified by this rule-based evaluator; "
            "detected text signals are not proof that a technical statement is correct."
        ),
        "concepts_to_revisit": concepts_to_revisit,
        "improvement_suggestion": suggestion,
        "example_structure": [
            "State the problem or concept.",
            "Explain the relevant technical approach.",
            "Describe your personal contribution or a clearly labeled hypothetical step.",
            "Name a trade-off and how you would verify the outcome."
        ],
        "rationale": (
            f"Rule-based text checks found signals in {signal_count} of five evaluation dimensions. "
            "These signals are formative and do not establish technical correctness."
        ),
        "mode": "transparent_rule_based_rubric_v1",
        "evaluation_notice": (
            "This rule-based review detects text signals only; it cannot verify whether "
            "technical statements are factually correct."
        )
    }
