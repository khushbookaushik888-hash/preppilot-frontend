"""
PrePilot 2.0 Document Parser
Handles PDF and DOCX extraction using PyMuPDF and python-docx.
Enforces size validation, format checks, and graceful error handling.
"""
import io
import re
from typing import Dict, Any, List, Optional
import fitz  # PyMuPDF
from docx import Document

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB

STANDARD_SECTIONS = [
    "education", "experience", "projects", "skills", "technical skills",
    "certifications", "achievements", "publications", "summary", "objective"
]

def validate_file(file_bytes: bytes, filename: str) -> None:
    if len(file_bytes) == 0:
        raise ValueError("The uploaded file is empty. Please upload a valid resume.")
    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        raise ValueError(f"File size exceeds maximum limit of {MAX_FILE_SIZE_BYTES // (1024 * 1024)}MB.")

    ext = filename.lower().split(".")[-1]
    if ext not in ["pdf", "docx"]:
        raise ValueError(f"Unsupported file format '.{ext}'. PrePilot 2.0 accepts only PDF and DOCX documents.")

def extract_from_pdf(file_bytes: bytes) -> Dict[str, Any]:
    try:
        doc = fitz.open(stream=file_bytes, filetype="pdf")
    except Exception as e:
        raise ValueError(f"Corrupted or invalid PDF file: {str(e)}")

    pages_text: List[str] = []
    total_chars = 0

    for page_idx in range(len(doc)):
        page = doc[page_idx]
        text = page.get_text("text") or ""
        pages_text.append(text.strip())
        total_chars += len(text.strip())

    doc.close()

    # Check if scanned document (no embedded text layer)
    if total_chars < 50:
        return {
            "success": False,
            "error_type": "scanned_pdf",
            "message": "Scanned PDF detected without an embedded text layer. PrePilot 2.0 does not pretend OCR has occurred. Please upload a searchable PDF or a DOCX file.",
            "total_pages": len(pages_text),
            "raw_text": "",
            "sections": {}
        }

    full_text = "\n\n".join(pages_text)
    sections = segment_resume_sections(full_text)

    return {
        "success": True,
        "format": "pdf",
        "total_pages": len(pages_text),
        "raw_text": full_text,
        "sections": sections
    }

def extract_from_docx(file_bytes: bytes) -> Dict[str, Any]:
    try:
        doc_stream = io.BytesIO(file_bytes)
        doc = Document(doc_stream)
    except Exception as e:
        raise ValueError(f"Corrupted or invalid DOCX document: {str(e)}")

    paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
    full_text = "\n".join(paragraphs)

    if len(full_text) < 30:
        raise ValueError("Document contains insufficient text. Please verify your resume contents.")

    sections = segment_resume_sections(full_text)

    return {
        "success": True,
        "format": "docx",
        "total_pages": 1,
        "raw_text": full_text,
        "sections": sections
    }

def segment_resume_sections(full_text: str) -> Dict[str, str]:
    lines = full_text.splitlines()
    sections: Dict[str, List[str]] = {"general": []}
    current_section = "general"

    section_header_pattern = re.compile(
        r"^(?:(?:\d+\.?)?\s*)(" + "|".join(STANDARD_SECTIONS) + r")\s*[:\-_]?$",
        re.IGNORECASE
    )

    for line in lines:
        cleaned = line.strip()
        if not cleaned:
            continue

        # Check if line looks like a section header
        match = section_header_pattern.match(cleaned)
        if match or (len(cleaned) < 30 and cleaned.lower() in STANDARD_SECTIONS):
            header = cleaned.lower().replace(":", "").replace("-", "").strip()
            current_section = header
            if current_section not in sections:
                sections[current_section] = []
        else:
            sections[current_section].append(cleaned)

    return {k: "\n".join(v) for k, v in sections.items() if v}

def parse_resume_bytes(file_bytes: bytes, filename: str) -> Dict[str, Any]:
    validate_file(file_bytes, filename)
    ext = filename.lower().split(".")[-1]
    if ext == "pdf":
        return extract_from_pdf(file_bytes)
    else:
        return extract_from_docx(file_bytes)
