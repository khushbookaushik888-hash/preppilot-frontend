/**
 * PrePilot 2.0 Improvement Plan Controller
 */
import { store } from "../db/store.js";

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://127.0.0.1:8000";

function isEvidenceBackedRecommendation(item, claims, roleData, practicalResult) {
  if (
    !item ||
    typeof item.recommendation_id !== "string" ||
    typeof item.skill_tag !== "string" ||
    typeof item.reason !== "string" ||
    !item.reason.trim() ||
    typeof item.practice_task !== "string" ||
    !item.practice_task.trim() ||
    !item.evidence ||
    typeof item.evidence !== "object"
  ) return false;

  const evidence = item.evidence;
  if (evidence.source === "target_role_mapping") {
    const requirement = roleData?.requirements?.find(
      (candidate) =>
        candidate.requirement_id === evidence.requirement_id &&
        ["Needs Clarification", "Not Yet Evidenced"].includes(candidate.status)
    );
    const supportingClaims = Array.isArray(requirement?.supporting_claims)
      ? requirement.supporting_claims
      : [];
    return Boolean(
      requirement &&
      Array.isArray(evidence.supporting_claims) &&
      evidence.supporting_claims.every((claimId) =>
        supportingClaims.includes(claimId) &&
        claims.some((claim) => claim.claim_id === claimId)
      )
    );
  }

  if (evidence.source === "claim_assessment") {
    return claims.some((claim) =>
      claim.claim_id === evidence.claim_id &&
      claim.assessment_status === evidence.assessment_status &&
      ["Not Yet Demonstrated", "Partially Demonstrated"].includes(claim.assessment_status)
    );
  }

  return evidence.source === "practical_scenario" &&
    practicalResult !== null &&
    evidence.score === practicalResult.score &&
    evidence.evidence_count === practicalResult.evidence_count;
}

export async function getPlan(req, res) {
  try {
    const userId = req.user.user_id;
    const claims = store.getClaimsByUserId(userId).filter(
      (claim) => claim.candidate_confirmed === true
    );
    const roleData = store.getTargetRoleByUserId(userId);
    const practicalTasks = store.getPracticalTasksByUserId(userId);
    const scoredTasks = practicalTasks.filter((task) =>
      typeof task.score === "number" && Number.isFinite(task.score)
    );
    const practicalResult = scoredTasks.length > 0
      ? {
          score: Number((
            scoredTasks.reduce((total, task) => total + task.score, 0) / scoredTasks.length
          ).toFixed(2)),
          source: "practical_scenarios",
          evidence_count: scoredTasks.length,
          created_at: scoredTasks
            .map((task) => task.created_at)
            .filter(Boolean)
            .sort()
            .at(-1) || null
        }
      : null;

    const existing = store.getRecommendationsByUserId(userId).filter(
      (item) => isEvidenceBackedRecommendation(item, claims, roleData, practicalResult)
    );
    if (existing.length > 0) {
      return res.json({ success: true, plan: existing });
    }

    // Generate fresh plan based on candidate claims and role mapping
    let plan = [];
    try {
      const planRes = await fetch(`${AI_SERVICE_URL}/api/generate-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claims,
          role_mapping: roleData ? {
            role_info: { title: roleData.role.role_title },
            mapped_requirements: roleData.requirements
          } : {},
          practical_result: practicalResult
        }),
        signal: AbortSignal.timeout(8000)
      });

      if (planRes.ok) {
        const data = await planRes.json();
        plan = Array.isArray(data.plan) &&
          data.plan.every((item) =>
            isEvidenceBackedRecommendation(item, claims, roleData, practicalResult)
          )
          ? data.plan
          : [];
      }
    } catch (err) {
      console.warn("AI service plan generator offline:", err.message);
    }

    if (!plan || plan.length === 0) {
      return res.status(503).json({
        success: false,
        status: "recommendations_unavailable",
        practical_result: practicalResult,
        error: "Personalized recommendations are currently unavailable or there is not enough assessment evidence. Please try again later."
      });
    }

    const saved = store.saveRecommendations(plan, userId, "sess_default");
    return res.json({ success: true, plan: saved, practical_result: practicalResult });
  } catch (err) {
    console.error("Get plan error:", err);
    return res.status(500).json({ success: false, error: "Internal error retrieving improvement plan." });
  }
}

export function togglePlanStatus(req, res) {
  const userId = req.user.user_id;
  const { id } = req.params;

  const updated = store.toggleRecommendationStatus(userId, id);
  if (!updated) {
    return res.status(404).json({ success: false, error: "Recommendation not found." });
  }

  return res.json({ success: true, item: updated });
}
