import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { authApi } from "../services/api";

let googleScriptPromise;
let googleStatePromise;

function requestGoogleState() {
  if (!googleStatePromise) {
    googleStatePromise = authApi.googleState().finally(() => {
      googleStatePromise = null;
    });
  }
  return googleStatePromise;
}

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    const script = existing || document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      reject(new Error("Google sign-in could not be loaded. Check your connection and retry."));
    };
    if (!existing) document.head.appendChild(script);
  }).catch((error) => {
    googleScriptPromise = null;
    throw error;
  });

  return googleScriptPromise;
}

export default function GoogleSignInButton({ onCredential, disabled = false, action = "signin" }) {
  const buttonRef = useRef(null);
  const callbackRef = useRef(onCredential);
  const disabledRef = useRef(disabled);
  const busyRef = useRef(false);
  const [status, setStatus] = useState("loading");
  const [message, setMessage] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    callbackRef.current = onCredential;
    disabledRef.current = disabled;
  }, [disabled, onCredential]);

  useEffect(() => {
    let active = true;
    const buttonElement = buttonRef.current;

    async function initialize() {
      try {
        const config = await authApi.googleConfig();
        if (!active) return;
        if (!config.enabled || !config.client_id) {
          setStatus("disabled");
          return;
        }

        const { state } = await requestGoogleState();
        if (!active) return;
        await loadGoogleIdentityScript();
        if (!active || !buttonElement) return;

        window.google.accounts.id.initialize({
          client_id: config.client_id,
          nonce: state,
          callback: async (response) => {
            const credential = response?.credential;
            if (!credential || busyRef.current || disabledRef.current) return;
            busyRef.current = true;
            setIsBusy(true);
            setMessage("");
            try {
              await callbackRef.current({ credential, state });
            } catch (error) {
              setMessage(error.message || "Google sign-in could not be completed. Try again.");
              setStatus("loading");
              setAttempt((current) => current + 1);
            } finally {
              busyRef.current = false;
              if (active) setIsBusy(false);
            }
          }
        });
        window.google.accounts.id.renderButton(buttonElement, {
          theme: "outline",
          size: "large",
          shape: "rectangular",
          text: "continue_with",
          width: Math.min(buttonElement.clientWidth || 360, 400),
          logo_alignment: "left"
        });
        setStatus("ready");
      } catch (error) {
        if (!active) return;
        setMessage(error.message || "Google sign-in is unavailable. Use email and password or retry.");
        setStatus("error");
      }
    }

    initialize();
    return () => {
      active = false;
      if (buttonElement) buttonElement.replaceChildren();
    };
  }, [action, attempt]);

  return (
    <div className="space-y-2">
      {status === "loading" && (
        <div
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-600"
          role="status"
        >
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading Google sign-in…
        </div>
      )}
      {status === "disabled" && (
        <p className="text-center text-xs text-slate-500">
          Google sign-in is not configured. Use your email and password.
        </p>
      )}
      <div
        aria-disabled={disabled || isBusy}
        className={`${status === "ready" ? "" : "hidden"} ${disabled || isBusy ? "pointer-events-none opacity-60" : ""}`}
        ref={buttonRef}
      />
      {status === "error" && (
        <button
          className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-indigo-100"
          onClick={() => {
            setMessage("");
            setStatus("loading");
            setAttempt((current) => current + 1);
          }}
          type="button"
        >
          Retry Google sign-in
        </button>
      )}
      {message && <p className="text-center text-sm text-rose-700" role="alert">{message}</p>}
      {status === "ready" && (
        <p className="text-center text-xs text-slate-500">
          Close the Google window to cancel; your account will not be changed.
        </p>
      )}
    </div>
  );
}
