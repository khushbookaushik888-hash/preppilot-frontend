const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:5001/api"
).replace(/\/+$/, "");

const TOKEN_KEY = "prepilot_auth_token";

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getAuthToken() {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveAuthToken(token) {
  try {
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    throw new Error("Your browser could not save this login session. Check its privacy settings and try again.");
  }
}

export function clearAuthToken() {
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // The current page still clears its in-memory authentication state.
  }
}

export async function apiRequest(path, { token, auth = true, credentials = "omit", ...options } = {}) {
  const headers = new Headers(options.headers || {});
  const authToken = auth ? token ?? getAuthToken() : null;

  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      credentials
    });
  } catch {
    throw new ApiError("Cannot reach PrePilot right now. Check that the backend is running and try again.");
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      response.ok
        ? "The server returned an unreadable response."
        : "The server could not complete your request.",
      response.status
    );
  }

  if (!response.ok || data.success === false) {
    if (response.status === 401 && authToken) {
      window.dispatchEvent(new Event("prepilot:unauthorized"));
    }
    throw new ApiError(
      data.error || data.detail || "The server could not complete your request.",
      response.status
    );
  }

  return data;
}

export const authApi = {
  register({ name, email, password }) {
    return apiRequest("/auth/register", {
      method: "POST",
      auth: false,
      body: JSON.stringify({ name, email, password })
    });
  },
  login({ email, password }) {
    return apiRequest("/auth/login", {
      method: "POST",
      auth: false,
      body: JSON.stringify({ email, password })
    });
  },
  googleConfig() {
    return apiRequest("/auth/google/config", { method: "GET", auth: false });
  },
  googleState() {
    return apiRequest("/auth/google/state", {
      method: "POST",
      auth: false,
      credentials: "include"
    });
  },
  googleLogin({ credential, state }) {
    return apiRequest("/auth/google", {
      method: "POST",
      auth: false,
      credentials: "include",
      body: JSON.stringify({ credential, state })
    });
  },
  linkGoogle({ credential, state, password }) {
    return apiRequest("/auth/google/link", {
      method: "POST",
      credentials: "include",
      body: JSON.stringify({ credential, state, password })
    });
  },
  me(token) {
    return apiRequest("/auth/me", { method: "GET", token });
  }
};

export const resumeApi = {
  active() {
    return apiRequest("/resumes/active", { method: "GET" });
  },
  upload(file) {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest("/resumes/upload", {
      method: "POST",
      body: formData
    });
  },
  updateClaim(resumeId, claimId, updates) {
    return apiRequest(
      `/resumes/${encodeURIComponent(resumeId)}/claims/${encodeURIComponent(claimId)}`,
      {
        method: "PUT",
        body: JSON.stringify(updates)
      }
    );
  }
};

export const roleApi = {
  current() {
    return apiRequest("/roles/target", { method: "GET" });
  },
  save({ role_key, custom_jd }) {
    return apiRequest("/roles/target", {
      method: "POST",
      body: JSON.stringify({ role_key, custom_jd })
    });
  }
};

export const candidateApi = {
  get() {
    return apiRequest("/candidate", { method: "GET" });
  },
  saveProfile(profile) {
    return apiRequest("/candidate/profile", {
      method: "PUT",
      body: JSON.stringify({ profile })
    });
  },
  predict(profile) {
    return apiRequest("/candidate/predict", {
      method: "POST",
      body: JSON.stringify({ profile })
    });
  },
  clear() {
    return apiRequest("/candidate", { method: "DELETE" });
  }
};

export const planApi = {
  current() {
    return apiRequest("/plan", { method: "GET" });
  },
  toggle(recommendationId) {
    return apiRequest(`/plan/${encodeURIComponent(recommendationId)}/toggle`, {
      method: "PUT"
    });
  }
};

export const interviewApi = {
  sessions() {
    return apiRequest("/interview/sessions", { method: "GET" });
  },
  progress() {
    return apiRequest("/interview/progress", { method: "GET" });
  },
  get(sessionId) {
    return apiRequest(`/interview/sessions/${encodeURIComponent(sessionId)}`, {
      method: "GET"
    });
  },
  start({ interview_type, question_count }) {
    return apiRequest("/interview/start", {
      method: "POST",
      body: JSON.stringify({ interview_type, question_count })
    });
  },
  answer({ session_id, question_id, answer_text, skipped = false }) {
    return apiRequest("/interview/answer", {
      method: "POST",
      body: JSON.stringify({ session_id, question_id, answer_text, skipped })
    });
  },
  next(sessionId) {
    return apiRequest("/interview/next", {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId })
    });
  },
  report(sessionId) {
    const query = new URLSearchParams({ session_id: sessionId });
    return apiRequest(`/interview/report?${query.toString()}`, { method: "GET" });
  }
};
