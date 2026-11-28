# PrePilot 2.0 — Implementation Plan & SRS v2.0 Checklist

## 1. Executive Summary
PrePilot 2.0 transitions from a legacy Random Forest student readiness score predictor (v1.0) to an **evidence-based interview and career-readiness intelligence platform** as defined by SRS v2.0.

The core workflow implemented is:
**Resume Upload & Ingestion → Resume Claims Extraction & Confirmation → Target Role & Requirement Mapping → Evidence-Based Interview → Adaptive Follow-up → Practical Scenario / Skill Transfer → Traceable Evidence Report → Next-Best-Practice Improvement Planner.**

---

## 2. Repository & Branch Safety Audit

- **Current Git Branch**: `prepilot-v2-backup` (verified against remote `origin/prepilot-v2-backup`, ensuring `main` remains untouched).
- **Existing User Work Preserved**:
  - `ml/preppilot_readiness_model.joblib` (60,000-record trained Random Forest model preserved).
  - `ml/server.py`, `ml/predict.py`, `ml/train_readiness.py`, and training datasets.
  - Legacy v1.0 prediction retained as an experimental / comparative module accessible in the application.
- **Frontend Framework**: React 19 + Vite 8 + Tailwind CSS 4 + Lucide React + React Router v7. Successfully verified build with zero errors.
- **Backend Architecture**:
  - Application Backend: Node.js (v24.19.0) + Express, providing JWT auth, relational persistence, and workflow orchestration.
  - AI/NLP Backend: Python 3.14 + FastAPI + PyMuPDF + python-docx + Rubric-based evaluation engine.

---

## 3. SRS v2.0 Feature Checklist & Status

| SRS Requirement | Description | Status | Implementation Details |
|---|---|---|---|
| **FR-1.1 – 1.4** | Candidate Profile & Auth | **Planned** | JWT auth, bcrypt password hashing, session isolation, profile editing, resume deletion. |
| **FR-2.1 – 2.5** | Resume Ingestion & Parsing | **Planned** | PDF (PyMuPDF) & DOCX (python-docx) extraction, file size limits, error handling, editable preview. |
| **FR-2.6 – 2.7** | Resume Claim Evidence Map | **Planned** | Extraction of testable claims (skill, project, responsibility, metric, decision), team vs. individual ownership attribution. |
| **FR-3.1 – 3.5** | Target Role & Job Description | **Planned** | Target role selection, optional JD text analysis, requirement mapping with explicit gap reasoning (Matched / Partially Evidenced / Not Yet Evidenced). |
| **FR-4.1 – 4.7** | Evidence-Based Adaptive Interview | **Planned** | Controlled state machine (explanation → implementation → contribution → trade-offs → failure → transfer), claim-grounded probes, skip/decline tracking. |
| **FR-4.4** | Adaptive Follow-up Engine | **Planned** | Real-time response evaluation driving targeted follow-up probes for missing evidence or vague answers. |
| **FR-5.1 – 5.5** | Practical Scenario & Skill Transfer | **Planned** | Project failure debugging and constraint-change transfer scenarios evaluated against explicit rubrics. |
| **FR-6.1 – 6.7** | Evidence Evaluation & Reporting | **Planned** | 5-dimension rubric (Relevance, Correctness, Reasoning, Specificity, Application), 4 claim statuses (Supported, Partially Demonstrated, Not Yet Demonstrated, Not Assessed), traceable answer quotes. |
| **FR-7.1 – 7.5** | Next-Best-Practice Improvement Planner | **Planned** | Prioritized action items with rationale, practice exercises, and measurable completion criteria; probe retake support. |
| **NFR-9** | AI Failure Handling & Transparency | **Planned** | Explicit DEMO / SIMULATED badges when external LLM keys are absent, zero fabricated scores, graceful degradation. |
| **Legacy v1.0** | Random Forest Readiness Module | **Preserved** | Accessible in navigation as a standalone experimental module without cluttering v2.0 workflow. |

---

## 4. Implementation Strategy & Milestones

1. **AI/NLP FastAPI Backend (`ai_service/`)**:
   - Resume parser (PDF & DOCX using PyMuPDF and python-docx).
   - Structured claim extractor and Claim Evidence Map generator.
   - Role requirement matcher with explainable rationale.
   - State-machine interview engine with grounded questions and adaptive follow-up generator.
   - Practical scenario and transfer probe generator.
   - 5-dimension rubric evaluator with transcript evidence citation.
   - Prioritized recommendation engine.

2. **Application Backend (`server/`)**:
   - Express server with JWT authentication (register, login, me).
   - Relational database schema (matching SRS 7.1 entities).
   - Endpoints for resume upload, claims review, roles, interview sessions, answers, reports, and improvement plan.
   - User-level data isolation.

3. **Frontend Rebuild (`src/`)**:
   - Modern, clean SaaS UI with professional slate/indigo palette.
   - Authentication flow & protected route wrapper.
   - Step-by-step PrePilot 2.0 workflow:
     1. Resume Upload & Extraction Preview
     2. Confirmed Claim Evidence Map
     3. Target Role & Requirement Mapping
     4. Interactive Adaptive Interview Room
     5. Practical Scenario Challenge
     6. Traceable Evidence Report
     7. Improvement Action Planner
   - Legacy v1.0 Readiness Predictor view maintained for historical continuity.

4. **Testing, Verification & Demonstration**:
   - Synthetic candidate end-to-end demo flow (Appendix A of SRS v2.0: Random Forest project defense).
   - Automated tests for backend, parser, and interview engine.
   - Verification of error handling (corrupted file, empty answer, AI fallback).

## 5. Phase 2E — Interview History, Reports, Comparison & Progress

- Added authenticated Interview History and Interview Progress views using persisted sessions and evaluations only.
- Saved reports show actual questions, answers, skips, rubric feedback, evidence categories, and recommendations; older answers without saved evaluations remain explicitly unassessed/unavailable rather than receiving generated feedback.
- Completed reports can be compared only when both belong to the authenticated user and share the same target role. Comparisons do not calculate improvement scores.
- Added `GET /api/interview/progress` for user-scoped counts, distributions, saved evaluation topics, and per-session rubric counts.
- Existing session/report APIs remain ownership-scoped; incomplete sessions can be resumed through the existing authenticated session endpoint.
- Verification uses temporary JSON databases and test accounts. The project database and model/data assets are not used by Phase 2E tests.

## Phase 2J — Readiness Prediction Integration Fix

- The assessment sends the entered model feature values to the authenticated application API; the application backend forwards them to the ML service and persists readiness only after validating a live model response.
- Incomplete or invalid inputs and unavailable/invalid model responses do not produce fallback predictions. The readiness view displays only persisted live predictions and does not invent a probability or inference-time value.
- The browser uses `VITE_API_BASE_URL` for the application API. Readiness inference is handled server-side; no browser ML endpoint is required.
- Verification: ML validation unit tests and the backend integration/security/data-safety suite pass. The production bundle compiles in an isolated temporary directory with a test-only API URL. A normal production build still requires the deployment's real HTTPS `VITE_API_BASE_URL`; none is configured in this worktree.
- No live candidate input or model prediction was generated during this continuation. The Phase 1 persistence test was not run because it rewrites `ml/phase1_test_report.json`.
