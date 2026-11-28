import { createContext, useContext, useEffect, useState } from "react";
import { candidateApi } from "../services/api";
import { useAuth } from "../hooks/useAuth";

const StudentContext = createContext();
const EMPTY_PROFILE = null;

export function StudentProvider({ children }) {
  const { user } = useAuth();
  const [profile, setProfileState] = useState(EMPTY_PROFILE);
  const [prediction, setPrediction] = useState(null);
  const [profileUpdatedAt, setProfileUpdatedAt] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isPredicting, setIsPredicting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setProfileState(null);
      setPrediction(null);
      setProfileUpdatedAt(null);
      setError("");
    });
    if (!user) {
      queueMicrotask(() => {
        if (active) setIsLoading(false);
      });
      return undefined;
    }

    queueMicrotask(() => {
      if (active) setIsLoading(true);
    });
    candidateApi.get()
      .then((data) => {
        if (!active) return;
        setProfileState(data.profile);
        setPrediction(data.readiness);
        setProfileUpdatedAt(data.profile_updated_at);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || "Could not load your candidate data.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const setProfile = (nextProfile) => setProfileState(nextProfile);

  const saveProfile = async (nextProfile) => {
    setError("");
    const result = await candidateApi.saveProfile(nextProfile);
    setProfileState(result.profile);
    setProfileUpdatedAt(result.updated_at);
    return result.profile;
  };

  const predictReadiness = async (studentData) => {
    setIsPredicting(true);
    setError("");
    try {
      const result = await candidateApi.predict(studentData);
      setProfileState(result.profile);
      setPrediction(result.readiness);
      setProfileUpdatedAt(result.profile_updated_at);
      return result.readiness;
    } catch (predictionError) {
      setPrediction(null);
      setError(predictionError.message);
      throw predictionError;
    } finally {
      setIsPredicting(false);
    }
  };

  const clearCandidateData = async () => {
    await candidateApi.clear();
    setProfileState(null);
    setPrediction(null);
    setProfileUpdatedAt(null);
  };

  return (
    <StudentContext.Provider
      value={{
        profile,
        setProfile,
        saveProfile,
        clearCandidateData,
        prediction,
        predictReadiness,
        isPredicting,
        isLoading,
        isLiveMLConnected: prediction?.mode === "live_ml",
        profileUpdatedAt,
        error
      }}
    >
      {children}
    </StudentContext.Provider>
  );
}

export function useStudent() {
  const context = useContext(StudentContext);
  if (!context) throw new Error("useStudent must be used within a StudentProvider");
  return context;
}
