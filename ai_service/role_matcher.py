"""
PrePilot 2.0 Target Role & Requirement Mapping
Compares candidate resume claims against role requirements with explainable gap rationale.
"""
import re
from typing import List, Dict, Any

STANDARD_ROLE_PROFILES = {
    "sde": {
        "title": "Software Development Engineer (SDE)",
        "level": "Entry / Graduate",
        "description": "Designs, develops, tests, and maintains scalable software applications with strong DSA and system foundations.",
        "requirements": [
            {
                "requirement_id": "REQ-SDE-01",
                "text": "Proficiency in Data Structures and Algorithms (Trees, Graphs, DP, Sorting)",
                "skill_tag": "Data Structures & Algorithms",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-SDE-02",
                "text": "Solid object-oriented design and modular backend development (Java, Python, C++, or Go)",
                "skill_tag": "Backend Engineering",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-SDE-03",
                "text": "Relational database modeling, query optimization, and transaction ACID properties",
                "skill_tag": "Databases & SQL",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-SDE-04",
                "text": "RESTful API design, authentication, and HTTP request lifecycles",
                "skill_tag": "Web Development",
                "importance": "Should"
            },
            {
                "requirement_id": "REQ-SDE-05",
                "text": "Debugging, unit testing, and Git version control workflows",
                "skill_tag": "Software Engineering",
                "importance": "Must"
            }
        ]
    },
    "aiml": {
        "title": "AI/ML Engineer",
        "level": "Entry / Graduate",
        "description": "Builds, validates, and deploys predictive machine learning models and data preprocessing pipelines.",
        "requirements": [
            {
                "requirement_id": "REQ-ML-01",
                "text": "Supervised & Unsupervised Machine Learning principles (Random Forest, SVM, Regression, Clustering)",
                "skill_tag": "Machine Learning",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-ML-02",
                "text": "Python numerical computing and data processing (NumPy, Pandas, Scikit-Learn)",
                "skill_tag": "Python",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-ML-03",
                "text": "Feature engineering, data leakage prevention, and train/test validation methodologies",
                "skill_tag": "Machine Learning",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-ML-04",
                "text": "Evaluation metrics (Precision, Recall, F1, ROC-AUC, Confusion Matrix) and model trade-offs",
                "skill_tag": "Machine Learning",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-ML-05",
                "text": "Model serving and API deployment (FastAPI, Flask, Docker)",
                "skill_tag": "Backend Engineering",
                "importance": "Should"
            }
        ]
    },
    "fullstack": {
        "title": "Full Stack Web Developer",
        "level": "Entry / Graduate",
        "description": "Builds end-to-end responsive web applications with interactive client interfaces and secure backend services.",
        "requirements": [
            {
                "requirement_id": "REQ-FS-01",
                "text": "Modern Frontend UI development with React, component state, and responsive styling",
                "skill_tag": "Web Development",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-FS-02",
                "text": "Server-side API architecture (Node.js, Express, or Python)",
                "skill_tag": "Web Development",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-FS-03",
                "text": "Database integration (PostgreSQL, MySQL, or MongoDB) and data schema design",
                "skill_tag": "Databases & SQL",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-FS-04",
                "text": "JWT/OAuth authentication, authorization, and secure session management",
                "skill_tag": "Software Engineering",
                "importance": "Must"
            }
        ]
    },
    "data_eng": {
        "title": "Data Engineer / Analyst",
        "level": "Entry / Graduate",
        "description": "Designs data ingestion pipelines, cleans and structures relational datasets, and extracts business insights.",
        "requirements": [
            {
                "requirement_id": "REQ-DE-01",
                "text": "Advanced SQL queries, window functions, joins, and database indexing",
                "skill_tag": "Databases & SQL",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-DE-02",
                "text": "Python ETL scripting, data wrangling, and automated ingestion pipelines",
                "skill_tag": "Python",
                "importance": "Must"
            },
            {
                "requirement_id": "REQ-DE-03",
                "text": "Data modeling, schema design (Star / Snowflake), and normalization",
                "skill_tag": "Databases & SQL",
                "importance": "Should"
            }
        ]
    }
}

STANDARD_ROLE_PROFILES.update({
    "python_dev": {
        "title": "Python Developer",
        "level": "Entry / Graduate",
        "description": "Builds maintainable Python applications, APIs, and data-processing tools.",
        "requirements": [
            {"requirement_id": "REQ-PY-01", "text": "Python programming, modular code, and error handling", "skill_tag": "Python", "importance": "Must"},
            {"requirement_id": "REQ-PY-02", "text": "Building APIs or backend services with a Python framework", "skill_tag": "Backend Engineering", "importance": "Must"},
            {"requirement_id": "REQ-PY-03", "text": "Automated testing, debugging, and version control", "skill_tag": "Software Engineering", "importance": "Should"}
        ]
    },
    "data_analyst": {
        "title": "Data Analyst",
        "level": "Entry / Graduate",
        "description": "Uses SQL, data analysis, and visualization to communicate evidence-based findings.",
        "requirements": [
            {"requirement_id": "REQ-DA-01", "text": "SQL querying, joins, and aggregations", "skill_tag": "Databases & SQL", "importance": "Must"},
            {"requirement_id": "REQ-DA-02", "text": "Data cleaning and analysis with Python, Pandas, or spreadsheets", "skill_tag": "Data Analysis", "importance": "Must"},
            {"requirement_id": "REQ-DA-03", "text": "Data visualization and communicating analytical findings", "skill_tag": "Data Visualization", "importance": "Should"}
        ]
    },
    "software_dev": {
        "title": "Software Developer",
        "level": "Entry / Graduate",
        "description": "Designs, implements, tests, and maintains software applications.",
        "requirements": [
            {"requirement_id": "REQ-SW-01", "text": "Programming fundamentals and object-oriented design", "skill_tag": "Software Engineering", "importance": "Must"},
            {"requirement_id": "REQ-SW-02", "text": "Data structures, algorithms, and problem solving", "skill_tag": "Data Structures & Algorithms", "importance": "Must"},
            {"requirement_id": "REQ-SW-03", "text": "Testing, debugging, and collaborative version control", "skill_tag": "Software Engineering", "importance": "Should"}
        ]
    },
    "frontend": {
        "title": "Frontend Developer",
        "level": "Entry / Graduate",
        "description": "Builds accessible, responsive, interactive web interfaces.",
        "requirements": [
            {"requirement_id": "REQ-FE-01", "text": "HTML, CSS, and JavaScript for responsive interfaces", "skill_tag": "Web Development", "importance": "Must"},
            {"requirement_id": "REQ-FE-02", "text": "React components, state management, and reusable UI", "skill_tag": "Web Development", "importance": "Must"},
            {"requirement_id": "REQ-FE-03", "text": "Accessibility, browser testing, and frontend performance", "skill_tag": "Frontend Engineering", "importance": "Should"}
        ]
    }
})

STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "develop", "developed",
    "experience", "for", "from", "good", "have", "in", "including", "is", "it",
    "knowledge", "must", "of", "on", "or", "our", "required", "requirement",
    "should", "skill", "skills", "strong", "the", "their", "to", "using", "with",
    "work", "working", "year", "years"
}


def _tokens(value: str) -> set:
    return {
        token for token in re.findall(r"[a-z0-9+#.]+", value.lower())
        if len(token) > 1 and token not in STOP_WORDS
    }


def _custom_requirements(custom_jd: str) -> List[Dict[str, str]]:
    requirements = []
    seen = set()
    for part in re.split(r"[\r\n;!?]+|(?<=[.!?])\s+", custom_jd):
        text = re.sub(r"^\s*[-*•\d.)\s]+", "", part).strip(" :-")
        if len(text) < 12:
            continue
        key = text.casefold()
        if key in seen:
            continue
        seen.add(key)
        requirements.append({
            "requirement_id": f"REQ-CUST-{len(requirements) + 1:03d}",
            "text": text[:300],
            "skill_tag": "Job Description",
            "importance": "Must"
        })
        if len(requirements) == 30:
            break
    return requirements


def match_claims_to_role(claims: List[Dict[str, Any]], role_key: str, custom_jd: str = "") -> Dict[str, Any]:
    if role_key not in STANDARD_ROLE_PROFILES:
        raise ValueError("Select one of the supported target roles.")
    if not isinstance(custom_jd, str):
        raise ValueError("Job description must be text.")
    if len(custom_jd) > 10000:
        raise ValueError("Job description must be 10,000 characters or fewer.")

    role_info = STANDARD_ROLE_PROFILES[role_key]
    requirements = list(role_info["requirements"])

    confirmed_claims = [
        claim for claim in claims
        if isinstance(claim, dict) and claim.get("candidate_confirmed") is True
    ]
    if custom_jd.strip():
        requirements.extend(_custom_requirements(custom_jd.strip()))

    mapped_requirements: List[Dict[str, Any]] = []

    for req in requirements:
        requirement_tokens = _tokens(f"{req['text']} {req['skill_tag']}")
        evidence = []
        for claim in confirmed_claims:
            source_text = claim.get("source_text", "")
            related_skill = claim.get("related_skill", "")
            technologies = claim.get("technologies_used", [])
            technology_text = " ".join(
                item for item in technologies if isinstance(item, str)
            ) if isinstance(technologies, list) else ""
            source_overlap = requirement_tokens & _tokens(source_text)
            metadata_overlap = requirement_tokens & _tokens(f"{related_skill} {technology_text}")
            if source_overlap or metadata_overlap:
                evidence.append({
                    "claim": claim,
                    "source_overlap": source_overlap,
                    "metadata_overlap": metadata_overlap
                })

        supporting_claims = [item["claim"].get("claim_id") for item in evidence]
        needs_clarification = any(
            item["claim"].get("ownership_type") == "team" and
            not str(item["claim"].get("personal_contribution", "")).strip()
            for item in evidence
        )

        if evidence and needs_clarification:
            match_status = "Needs Clarification"
            reason = "A confirmed team claim is related, but the student's individual contribution is not specified."
            next_step = "Clarify your personal contribution, decisions, and work within the team."
        elif any(len(item["source_overlap"]) >= 2 for item in evidence):
            match_status = "Matched"
            reason = "A confirmed resume claim explicitly mentions related terms. This is resume evidence, not an independent skills assessment."
            next_step = "Prepare a specific example explaining your approach and individual contribution."
        elif evidence:
            match_status = "Partially Evidenced"
            reason = "A confirmed claim has related wording or technologies, but the resume does not yet show enough detail for a clear match."
            next_step = "Add or prepare a concrete example that demonstrates this requirement."
        else:
            match_status = "Not Yet Evidenced"
            reason = "No confirmed resume claim currently provides evidence for this requirement. This does not indicate lack of ability."
            next_step = "Identify a truthful example or practice this area before adding evidence."

        mapped_requirements.append({
            "requirement_id": req["requirement_id"],
            "text": req["text"],
            "skill_tag": req["skill_tag"],
            "importance": req["importance"],
            "status": match_status,
            "supporting_claims": supporting_claims,
            "reason": reason,
            "next_step": next_step
        })

    summary = {
        "total_requirements": len(mapped_requirements),
        "matched": sum(1 for r in mapped_requirements if r["status"] == "Matched"),
        "partially_evidenced": sum(1 for r in mapped_requirements if r["status"] == "Partially Evidenced"),
        "needs_clarification": sum(1 for r in mapped_requirements if r["status"] == "Needs Clarification"),
        "not_yet_evidenced": sum(1 for r in mapped_requirements if r["status"] == "Not Yet Evidenced"),
        "target_role": role_info["title"],
        "level": role_info["level"]
    }

    return {
        "role_info": role_info,
        "mapped_requirements": mapped_requirements,
        "summary": summary
    }
