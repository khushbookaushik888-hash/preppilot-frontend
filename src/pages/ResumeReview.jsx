import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  LoaderCircle,
  Pencil,
  Save,
  Sparkles,
  Upload,
  X
} from "lucide-react";
import { resumeApi } from "../services/api";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = [".pdf", ".docx"];

function validateFile(file) {
  const filename = file.name.toLowerCase();
  if (!ACCEPTED_EXTENSIONS.some((extension) => filename.endsWith(extension))) {
    return "Choose a PDF or DOCX file.";
  }
  if (file.size === 0) {
    return "This file is empty. Choose a resume with content.";
  }
  if (file.size > MAX_FILE_SIZE) {
    return "The file must be 10 MB or smaller.";
  }
  return "";
}

function formatFileSize(size) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function getResumeSections(resume) {
  const sections = resume?.sections_json;
  if (!sections || typeof sections !== "object" || Array.isArray(sections)) return [];

  return Object.entries(sections).filter(
    ([, content]) => typeof content === "string" && content.trim()
  );
}

function getClaimsForResume(claims, resume) {
  if (!resume || !Array.isArray(claims)) return [];
  return claims.filter((claim) => claim?.resume_id === resume.resume_id);
}

export default function ResumeReview() {
  const fileInputRef = useRef(null);
  const [resume, setResume] = useState(null);
  const [claims, setClaims] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [busyClaimId, setBusyClaimId] = useState("");
  const [editingClaimId, setEditingClaimId] = useState("");
  const [editText, setEditText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadActiveResume = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const result = await resumeApi.active();
      const activeResume = result.resume && typeof result.resume === "object"
        ? result.resume
        : null;
      setResume(activeResume);
      setClaims(getClaimsForResume(result.claims, activeResume));
    } catch (requestError) {
      setError(requestError.message || "Unable to load your resume.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    resumeApi.active()
      .then((result) => {
        if (!active) return;
        const activeResume = result.resume && typeof result.resume === "object"
          ? result.resume
          : null;
        setResume(activeResume);
        setClaims(getClaimsForResume(result.claims, activeResume));
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to load your resume.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectFile = (file) => {
    setError("");
    setNotice("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const validationError = validateFile(file);
    setSelectedFile(validationError ? null : file);
    if (validationError) setError(validationError);
  };

  const handleUpload = async (event) => {
    event.preventDefault();
    if (!selectedFile || isUploading) return;

    setIsUploading(true);
    setError("");
    setNotice("");
    setEditingClaimId("");
    try {
      const result = await resumeApi.upload(selectedFile);
      if (!result.resume || typeof result.resume !== "object" || !Array.isArray(result.claims)) {
        throw new Error("The server response did not contain parsed resume data. Please try again.");
      }
      setResume(result.resume);
      setClaims(getClaimsForResume(result.claims, result.resume));
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setNotice(result.message || "Your resume was processed successfully.");
    } catch (requestError) {
      setError(requestError.message || "Resume processing could not be completed.");
    } finally {
      setIsUploading(false);
    }
  };

  const saveClaim = async (claim) => {
    const sourceText = editText.trim();
    if (!sourceText || sourceText.length > 2000) {
      setError("Claim text must contain 1 to 2,000 characters.");
      return;
    }

    setBusyClaimId(claim.claim_id);
    setError("");
    try {
      const updates = { source_text: sourceText };
      if (claim.candidate_confirmed) updates.candidate_confirmed = false;
      const result = await resumeApi.updateClaim(resume.resume_id, claim.claim_id, updates);
      setClaims((current) => current.map((item) =>
        item.claim_id === claim.claim_id ? result.claim : item
      ));
      setEditingClaimId("");
      setEditText("");
      setNotice(
        claim.candidate_confirmed
          ? "Claim updated. Please confirm it again to keep it in your reviewed claims."
          : "Claim text updated."
      );
    } catch (requestError) {
      setError(requestError.message || "Unable to update this claim.");
    } finally {
      setBusyClaimId("");
    }
  };

  const confirmClaim = async (claim) => {
    setBusyClaimId(claim.claim_id);
    setError("");
    try {
      const result = await resumeApi.updateClaim(resume.resume_id, claim.claim_id, {
        candidate_confirmed: true
      });
      setClaims((current) => current.map((item) =>
        item.claim_id === claim.claim_id ? result.claim : item
      ));
      setNotice("Claim confirmed. You can still edit it later.");
    } catch (requestError) {
      setError(requestError.message || "Unable to confirm this claim.");
    } finally {
      setBusyClaimId("");
    }
  };

  const onDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    selectFile(event.dataTransfer.files?.[0] || null);
  };

  const sections = getResumeSections(resume);
  const confirmedCount = claims.filter((claim) => claim.candidate_confirmed === true).length;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 p-6 text-white shadow-sm sm:p-8">
        <div className="flex items-start gap-4">
          <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:flex">
            <Sparkles className="h-6 w-6 text-indigo-200" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
              Resume review
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              Start with your experience
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-indigo-100">
              Upload a resume to extract its text and claims. Review each claim and confirm only what accurately represents your experience.
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          role="alert"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">{error}</div>
          {!isLoading && !resume && (
            <button
              className="shrink-0 font-semibold underline underline-offset-2"
              onClick={loadActiveResume}
              type="button"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {notice && (
        <div
          className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
          role="status"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="mb-5">
          <h3 className="text-lg font-bold text-slate-900">
            {resume ? "Upload a resume version" : "Upload your resume"}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            PDF or DOCX, up to 10 MB. Your file is processed by the PrePilot resume service.
          </p>
        </div>

        <form onSubmit={handleUpload}>
          <input
            ref={fileInputRef}
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="sr-only"
            id="resume-file"
            onChange={(event) => selectFile(event.target.files?.[0] || null)}
            type="file"
          />
          <label
            className={`flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors focus-within:ring-4 focus-within:ring-indigo-100 ${
              isDragging
                ? "border-indigo-500 bg-indigo-50"
                : "border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/50"
            }`}
            htmlFor="resume-file"
            onDragEnter={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setIsDragging(false);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={onDrop}
          >
            <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold text-slate-800">
              Drop your resume here or <span className="text-indigo-700">browse files</span>
            </span>
            <span className="mt-1 text-xs text-slate-500">PDF or DOCX · Maximum file size 10 MB</span>
          </label>

          {selectedFile && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <FileText className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">{selectedFile.name}</p>
                  <p className="text-xs text-slate-500">{formatFileSize(selectedFile.size)}</p>
                </div>
              </div>
              <button
                aria-label="Remove selected file"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                onClick={() => selectFile(null)}
                type="button"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            disabled={!selectedFile || isUploading || isLoading}
            type="submit"
          >
            {isUploading ? (
              <>
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                Parsing and extracting claims…
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload and review
              </>
            )}
          </button>
        </form>
      </section>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600">
          <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading your saved resume…
        </div>
      ) : resume ? (
        <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  Current resume
                </p>
                <h3 className="mt-1 break-all text-lg font-bold text-slate-900">
                  {resume.filename || "Uploaded resume"}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Extracted sections are shown as returned by the parser.
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                <span className="font-semibold">{confirmedCount}</span> of {claims.length} claims confirmed
              </div>
            </div>

            {sections.length > 0 ? (
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {sections.map(([name, content]) => (
                  <article
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    key={name}
                  >
                    <h4 className="text-sm font-bold capitalize text-slate-800">{name}</h4>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                      {content}
                    </p>
                  </article>
                ))}
              </div>
            ) : typeof resume.extracted_text === "string" && resume.extracted_text.trim() ? (
              <article className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <h4 className="text-sm font-bold text-slate-800">Extracted text</h4>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                  {resume.extracted_text}
                </p>
              </article>
            ) : (
              <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                The saved resume has no extracted text sections to display.
              </p>
            )}
          </section>

          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  Your review
                </p>
                <h3 className="mt-1 text-xl font-bold text-slate-900">Extracted claims</h3>
                <p className="mt-1 text-sm text-slate-600">
                  These are extracted statements, not verified evidence. Confirm only claims that are accurate.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                {claims.length} {claims.length === 1 ? "claim" : "claims"}
              </span>
            </div>

            {claims.length > 0 ? (
              <div className="space-y-3">
                {claims.map((claim) => {
                  const isEditing = editingClaimId === claim.claim_id;
                  const isBusy = busyClaimId === claim.claim_id;
                  const isConfirmed = claim.candidate_confirmed === true;

                  return (
                    <article
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                      key={claim.claim_id}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                            {claim.claim_type || "Claim"}
                          </span>
                          {claim.related_skill && (
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                              {claim.related_skill}
                            </span>
                          )}
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                            isConfirmed
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {isConfirmed ? (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {isConfirmed ? "Confirmed by you" : "Needs your review"}
                        </span>
                      </div>

                      {isEditing ? (
                        <div className="mt-4">
                          <label
                            className="mb-1.5 block text-sm font-medium text-slate-700"
                            htmlFor={`claim-${claim.claim_id}`}
                          >
                            Claim text
                          </label>
                          <textarea
                            autoFocus
                            className="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm leading-6 text-slate-800 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                            id={`claim-${claim.claim_id}`}
                            maxLength={2000}
                            onChange={(event) => setEditText(event.target.value)}
                            value={editText}
                          />
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                              disabled={isBusy}
                              onClick={() => saveClaim(claim)}
                              type="button"
                            >
                              {isBusy ? (
                                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              Save claim
                            </button>
                            <button
                              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              onClick={() => {
                                setEditingClaimId("");
                                setEditText("");
                              }}
                              type="button"
                            >
                              Cancel
                            </button>
                          </div>
                          {isConfirmed && (
                            <p className="mt-2 text-xs text-amber-700">
                              Saving changes will require you to confirm this claim again.
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-800">
                          {claim.source_text}
                        </p>
                      )}

                      {(claim.source_section || claim.source_reference) && (
                        <p className="mt-3 text-xs text-slate-500">
                          Source
                          {claim.source_section ? `: ${claim.source_section}` : ""}
                          {claim.source_reference ? ` · ${claim.source_reference}` : ""}
                        </p>
                      )}
                      {Array.isArray(claim.technologies_used) && claim.technologies_used.length > 0 && (
                        <p className="mt-2 text-xs text-slate-500">
                          Technologies: {claim.technologies_used.join(", ")}
                        </p>
                      )}

                      {!isEditing && (
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                          <button
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                            disabled={Boolean(busyClaimId)}
                            onClick={() => {
                              setError("");
                              setEditingClaimId(claim.claim_id);
                              setEditText(claim.source_text || "");
                            }}
                            type="button"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Edit text
                          </button>
                          {!isConfirmed && (
                            <button
                              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60"
                              disabled={Boolean(busyClaimId)}
                              onClick={() => confirmClaim(claim)}
                              type="button"
                            >
                              {isBusy ? (
                                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              Confirm claim
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
                No claims were returned for this resume. You can review the extracted sections above or upload an updated resume.
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-slate-900">Resume review is the first step.</p>
              <p className="mt-1 text-sm text-slate-600">
                Next, you’ll choose a target role and map its requirements to your confirmed claims.
              </p>
            </div>
            <Link
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-indigo-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-800 hover:bg-indigo-50"
              to="/target-role"
            >
              Next: Target role setup
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </section>
        </>
      ) : (
        !error && !isLoading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
            No resume has been uploaded to this account yet.
          </div>
        )
      )}
    </div>
  );
}
