import "dotenv/config";

const jwtSecret = process.env.JWT_SECRET;

if (
  typeof jwtSecret !== "string" ||
  jwtSecret.length < 32 ||
  new Set(jwtSecret).size < 12 ||
  jwtSecret.trim() !== jwtSecret
) {
  throw new Error(
    "JWT_SECRET must be configured with at least 32 non-whitespace characters and sufficient variety."
  );
}

export const JWT_SECRET = jwtSecret;

if (process.env.NODE_ENV === "production") {
  const aiServiceUrl = process.env.AI_SERVICE_URL;
  if (!aiServiceUrl) {
    throw new Error("AI_SERVICE_URL must be configured in production.");
  }
  try {
    const parsedAiUrl = new URL(aiServiceUrl);
    if (!["http:", "https:"].includes(parsedAiUrl.protocol)) {
      throw new Error();
    }
  } catch {
    throw new Error("AI_SERVICE_URL must be a valid HTTP or HTTPS URL in production.");
  }

  const frontendOrigins = process.env.FRONTEND_ORIGINS;
  if (!frontendOrigins) {
    throw new Error("FRONTEND_ORIGINS must be configured in production.");
  }

  const origins = frontendOrigins.split(",").map((origin) => origin.trim());
  if (origins.some((origin) => {
    try {
      const parsedOrigin = new URL(origin);
      return parsedOrigin.protocol !== "https:" || parsedOrigin.origin !== origin;
    } catch {
      return true;
    }
  })) {
    throw new Error("FRONTEND_ORIGINS must contain only HTTPS origins without paths in production.");
  }
}
