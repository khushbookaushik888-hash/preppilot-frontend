"""
PrePilot 2.0 Claim Extraction & Evidence Map
Transforms parsed resume content into structured, testable claims with traceability.
"""
import re
from typing import List, Dict, Any

ACTION_VERBS = [
    "built", "developed", "implemented", "designed", "created", "engineered",
    "deployed", "trained", "architected", "optimized", "integrated", "analyzed",
    "automated", "led", "managed", "configured", "evaluated", "tuned"
]

SKILL_KEYWORDS = {
    "Python": ["python", "pandas", "numpy", "scikit-learn", "pytorch", "tensorflow", "fastapi", "flask", "django"],
    "Machine Learning": ["random forest", "svm", "logistic regression", "gradient boosting", "xgboost", "classification", "clustering", "feature engineering"],
    "Data Structures & Algorithms": ["dsa", "leetcode", "trees", "graphs", "dynamic programming", "binary search", "recursion"],
    "Databases & SQL": ["sql", "mysql", "postgresql", "mongodb", "dbms", "database indexing", "normalization"],
    "Web Development": ["react", "javascript", "typescript", "node.js", "express", "html", "css", "tailwind", "rest api"],
    "Cloud & DevOps": ["docker", "kubernetes", "aws", "gcp", "azure", "ci/cd", "git", "linux", "jenkins"]
}

def detect_skills_in_text(text: str) -> List[str]:
    lower_text = text.lower()
    matched = []
    for skill, keywords in SKILL_KEYWORDS.items():
        if any(kw in lower_text for kw in keywords):
            matched.append(skill)
    return matched

def extract_structured_claims(parsed_resume: Dict[str, Any]) -> List[Dict[str, Any]]:
    claims: List[Dict[str, Any]] = []
    claim_counter = 1
    sections = parsed_resume.get("sections", {})

    # 1. Projects Section Claims
    project_text = sections.get("projects", "")
    if project_text:
        project_blocks = re.split(r"\n(?=[A-Z0-9\-\*\•\d\.\s]{3,30}:?)", project_text)
        for block in project_blocks:
            lines = [l.strip("-*• ").strip() for l in block.splitlines() if l.strip("-*• ").strip()]
            if not lines:
                continue
            title = lines[0]
            description = " ".join(lines[1:]) if len(lines) > 1 else lines[0]
            skills = detect_skills_in_text(block)

            # Check for metrics in project description
            metric_match = re.search(r"(\d+(?:\.\d+)?%\s*(?:accuracy|reduction|increase|improvement)|\b\d+k?\+?\s*(?:users|records|requests))", description, re.IGNORECASE)

            claims.append({
                "claim_id": f"CLM-{claim_counter:03d}",
                "source_text": title + ": " + description[:180] + ("..." if len(description) > 180 else ""),
                "claim_type": "Project",
                "related_skill": skills[0] if skills else "Software Engineering",
                "source_section": "Projects",
                "source_reference": f"Projects > {title[:40]}",
                "extraction_confidence": 0.92,
                "assessment_status": "Not Assessed",
                "ownership_type": "team",  # default, candidate can confirm/change
                "personal_contribution": "",
                "technologies_used": skills,
                "candidate_confirmed": False
            })
            claim_counter += 1

            if metric_match:
                claims.append({
                    "claim_id": f"CLM-{claim_counter:03d}",
                    "source_text": metric_match.group(1),
                    "claim_type": "Metric",
                    "related_skill": skills[0] if skills else "Project Performance",
                    "source_section": "Projects",
                    "source_reference": f"Projects > {title[:30]} (Quantified Outcome)",
                    "extraction_confidence": 0.88,
                    "assessment_status": "Not Assessed",
                    "ownership_type": "team",
                    "personal_contribution": "",
                    "technologies_used": skills,
                    "candidate_confirmed": False
                })
                claim_counter += 1

    # 2. Skills Section Claims
    skills_text = sections.get("skills", "") or sections.get("technical skills", "")
    if skills_text:
        skill_items = re.split(r"[,;|\n•]+", skills_text)
        added_skills = set()
        for item in skill_items:
            clean_item = item.strip("-*• ").strip()
            if 2 <= len(clean_item) <= 40 and clean_item.lower() not in added_skills:
                added_skills.add(clean_item.lower())
                claims.append({
                    "claim_id": f"CLM-{claim_counter:03d}",
                    "source_text": clean_item,
                    "claim_type": "Skill",
                    "related_skill": clean_item,
                    "source_section": "Skills",
                    "source_reference": f"Skills > {clean_item}",
                    "extraction_confidence": 0.95,
                    "assessment_status": "Not Assessed",
                    "ownership_type": "individual",
                    "personal_contribution": "",
                    "technologies_used": [clean_item],
                    "candidate_confirmed": False
                })
                claim_counter += 1
                if claim_counter > 12:  # Keep top claims for manageable interview blueprint
                    break

    return claims
