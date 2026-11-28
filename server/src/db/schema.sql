-- PrePilot 2.0 PostgreSQL DDL Schema (SRS v2.0 Section 7.1)

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
    user_id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255),
    google_sub VARCHAR(255) UNIQUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Resume Versions Table
CREATE TABLE IF NOT EXISTS resume_versions (
    resume_id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    file_path VARCHAR(512),
    filename VARCHAR(255),
    extracted_text TEXT,
    sections_json JSONB,
    version_no INT DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 3. Resume Claims Table
CREATE TABLE IF NOT EXISTS resume_claims (
    claim_id VARCHAR(64) PRIMARY KEY,
    resume_id VARCHAR(64) NOT NULL REFERENCES resume_versions(resume_id) ON DELETE CASCADE,
    user_id VARCHAR(64) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    source_span VARCHAR(255),
    claim_text TEXT NOT NULL,
    claim_type VARCHAR(64) NOT NULL, -- Skill, Project, Responsibility, Decision, Metric, Outcome
    related_skill VARCHAR(128),
    extraction_confidence FLOAT DEFAULT 0.90,
    assessment_status VARCHAR(64) DEFAULT 'Not Assessed', -- Supported, Partially Demonstrated, Not Yet Demonstrated, Not Assessed
    ownership_type VARCHAR(32) DEFAULT 'team', -- individual, team
    personal_contribution TEXT,
    technologies_used JSONB,
    candidate_confirmed BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Target Roles Table
CREATE TABLE IF NOT EXISTS target_roles (
    role_id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    role_key VARCHAR(64) NOT NULL,
    role_title VARCHAR(255) NOT NULL,
    level VARCHAR(64) DEFAULT 'Entry / Graduate',
    custom_jd TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 5. Role Requirements Table
CREATE TABLE IF NOT EXISTS role_requirements (
    requirement_id VARCHAR(64) PRIMARY KEY,
    role_id VARCHAR(64) NOT NULL REFERENCES target_roles(role_id) ON DELETE CASCADE,
    requirement_text TEXT NOT NULL,
    skill_tag VARCHAR(128) NOT NULL,
    importance VARCHAR(32) DEFAULT 'Must', -- Must, Should, Nice-to-have
    status VARCHAR(64) DEFAULT 'Not Yet Evidenced', -- Matched, Partially Evidenced, Not Yet Evidenced, Not Assessed
    reason TEXT
);

-- 6. Claim Requirement Links Table
CREATE TABLE IF NOT EXISTS claim_requirement_links (
    link_id VARCHAR(64) PRIMARY KEY,
    claim_id VARCHAR(64) NOT NULL REFERENCES resume_claims(claim_id) ON DELETE CASCADE,
    requirement_id VARCHAR(64) NOT NULL REFERENCES role_requirements(requirement_id) ON DELETE CASCADE,
    link_type VARCHAR(64) DEFAULT 'Direct Evidence'
);

-- 7. Interview Sessions Table
CREATE TABLE IF NOT EXISTS interview_sessions (
    session_id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    resume_id VARCHAR(64) REFERENCES resume_versions(resume_id) ON DELETE SET NULL,
    role_id VARCHAR(64) REFERENCES target_roles(role_id) ON DELETE SET NULL,
    status VARCHAR(32) DEFAULT 'active', -- active, completed, abandoned
    started_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP WITH TIME ZONE
);

-- 8. Interview Questions Table
CREATE TABLE IF NOT EXISTS interview_questions (
    question_id VARCHAR(64) PRIMARY KEY,
    session_id VARCHAR(64) NOT NULL REFERENCES interview_sessions(session_id) ON DELETE CASCADE,
    claim_id VARCHAR(64) REFERENCES resume_claims(claim_id) ON DELETE SET NULL,
    requirement_id VARCHAR(64),
    question_type VARCHAR(64) NOT NULL,
    question_text TEXT NOT NULL,
    assessment_purpose TEXT,
    sequence_no INT DEFAULT 1,
    is_follow_up BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 9. Answers Table
CREATE TABLE IF NOT EXISTS answers (
    answer_id VARCHAR(64) PRIMARY KEY,
    question_id VARCHAR(64) NOT NULL REFERENCES interview_questions(question_id) ON DELETE CASCADE,
    session_id VARCHAR(64) NOT NULL REFERENCES interview_sessions(session_id) ON DELETE CASCADE,
    user_id VARCHAR(64) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    answer_text TEXT NOT NULL,
    submitted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 10. Evidence Records Table
CREATE TABLE IF NOT EXISTS evidence_records (
    evidence_id VARCHAR(64) PRIMARY KEY,
    answer_id VARCHAR(64) NOT NULL REFERENCES answers(answer_id) ON DELETE CASCADE,
    claim_id VARCHAR(64) REFERENCES resume_claims(claim_id) ON DELETE SET NULL,
    rubric_json JSONB NOT NULL,
    evidence_excerpt TEXT,
    status VARCHAR(64) NOT NULL, -- Supported, Partially Demonstrated, Not Yet Demonstrated, Not Assessed
    evaluator_confidence FLOAT DEFAULT 0.88,
    rationale TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 11. Practical Tasks Table
CREATE TABLE IF NOT EXISTS practical_tasks (
    task_id VARCHAR(64) PRIMARY KEY,
    session_id VARCHAR(64) NOT NULL REFERENCES interview_sessions(session_id) ON DELETE CASCADE,
    claim_id VARCHAR(64) REFERENCES resume_claims(claim_id) ON DELETE SET NULL,
    task_type VARCHAR(64) NOT NULL,
    prompt TEXT NOT NULL,
    candidate_response TEXT,
    rubric_json JSONB,
    score FLOAT,
    status VARCHAR(64) DEFAULT 'Not Assessed',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 12. Recommendations Table
CREATE TABLE IF NOT EXISTS recommendations (
    recommendation_id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    session_id VARCHAR(64) REFERENCES interview_sessions(session_id) ON DELETE CASCADE,
    skill_tag VARCHAR(128) NOT NULL,
    priority VARCHAR(32) DEFAULT 'Medium', -- High, Medium, Low
    reason TEXT NOT NULL,
    practice_task TEXT NOT NULL,
    expected_outcome TEXT,
    measurable_completion_condition TEXT NOT NULL,
    completion_status VARCHAR(32) DEFAULT 'Pending', -- Pending, Completed
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
