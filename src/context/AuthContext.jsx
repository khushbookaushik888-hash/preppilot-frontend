import { useEffect, useState } from "react";
import { AuthContext } from "./authState";
import {
  ApiError,
  authApi,
  clearAuthToken,
  getAuthToken,
  saveAuthToken
} from "../services/api";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(getAuthToken()));
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    const handleUnauthorized = () => {
      clearAuthToken();
      setUser(null);
      setSessionError("Your login session expired. Please sign in again.");
      setIsLoading(false);
    };

    window.addEventListener("prepilot:unauthorized", handleUnauthorized);
    return () => {
      window.removeEventListener("prepilot:unauthorized", handleUnauthorized);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const token = getAuthToken();

    if (!token) return undefined;

    authApi.me(token)
      .then((result) => {
        if (active) setUser(result.user);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) {
          clearAuthToken();
        } else {
          setSessionError(error.message);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const establishSession = (result) => {
    if (!result.token || !result.user) {
      throw new Error("The server did not return a valid login session. Please try again.");
    }
    saveAuthToken(result.token);
    setUser(result.user);
    setSessionError("");
    return result.user;
  };

  const register = async (credentials) => {
    const result = await authApi.register(credentials);
    return establishSession(result);
  };

  const login = async (credentials) => {
    const result = await authApi.login(credentials);
    return establishSession(result);
  };

  const googleLogin = async (credentials) => {
    const result = await authApi.googleLogin(credentials);
    return establishSession(result);
  };

  const linkGoogle = async (credentials) => {
    const result = await authApi.linkGoogle(credentials);
    setUser(result.user);
    return result.user;
  };

  const logout = () => {
    clearAuthToken();
    setUser(null);
    setSessionError("");
  };

  return (
    <AuthContext.Provider
      value={{ user, isLoading, sessionError, register, login, googleLogin, linkGoogle, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
