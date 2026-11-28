import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Compass, LoaderCircle } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import GoogleSignInButton from "../components/GoogleSignInButton";

function getReturnPath(location) {
  const requestedPath = location.state?.from?.pathname;
  return typeof requestedPath === "string" &&
    requestedPath.startsWith("/") &&
    !requestedPath.startsWith("//")
    ? requestedPath
    : "/dashboard";
}

export default function Auth({ mode }) {
  const isRegister = mode === "register";
  const { login, register, googleLogin, sessionError } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateForm = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    setError("");
  };

  const validate = () => {
    if (isRegister && !form.name.trim()) return "Enter your name.";
    if (!form.email.trim()) return "Enter your email address.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return "Enter a valid email address.";
    }
    if (!form.password) return "Enter your password.";
    if (isRegister && form.password.length < 6) {
      return "Your password must be at least 6 characters long.";
    }
    return "";
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    setError("");
    try {
      const credentials = {
        email: form.email.trim(),
        password: form.password
      };
      if (isRegister) {
        await register({ ...credentials, name: form.name.trim() });
      } else {
        await login(credentials);
      }
      navigate(getReturnPath(location), { replace: true });
    } catch (requestError) {
      setError(requestError.message || "Unable to complete sign in. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleCredential = async (credentials) => {
    setIsSubmitting(true);
    setError("");
    try {
      await googleLogin(credentials);
      navigate(getReturnPath(location), { replace: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-white to-indigo-50 px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-indigo-950/5 sm:p-9">
        <Link to="/" className="mb-8 inline-flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white shadow-md shadow-indigo-500/20">
            <Compass className="h-5 w-5" />
          </span>
          <span className="text-xl font-bold tracking-tight text-slate-900">PrePilot</span>
        </Link>

        <div className="mb-6">
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-indigo-600">
            Student account
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isRegister ? "Create your account" : "Welcome back"}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {isRegister
              ? "Register to continue to your PrePilot workspace."
              : "Sign in to continue to your PrePilot workspace."}
          </p>
        </div>

        {sessionError && (
          <div
            className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900"
            role="status"
          >
            {sessionError}
          </div>
        )}

        {error && (
          <div
            className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
            role="alert"
          >
            {error}
          </div>
        )}

        <GoogleSignInButton
          action={isRegister ? "signup" : "signin"}
          disabled={isSubmitting}
          onCredential={handleGoogleCredential}
        />

        <div className="my-5 flex items-center gap-3" aria-hidden="true">
          <span className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-medium uppercase tracking-wide text-slate-400">or</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <form className="space-y-4" onSubmit={handleSubmit} noValidate>
          {isRegister && (
            <div>
              <label htmlFor="name" className="mb-1.5 block text-sm font-medium text-slate-700">
                Full name
              </label>
              <input
                autoComplete="name"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
                id="name"
                maxLength={120}
                name="name"
                onChange={updateForm}
                required
                value={form.name}
              />
            </div>
          )}

          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
              Email address
            </label>
            <input
              autoComplete="email"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
              id="email"
              inputMode="email"
              name="email"
              onChange={updateForm}
              required
              type="email"
              value={form.email}
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              autoComplete={isRegister ? "new-password" : "current-password"}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
              id="password"
              name="password"
              onChange={updateForm}
              required
              type="password"
              value={form.password}
            />
            {isRegister && (
              <p className="mt-1.5 text-xs text-slate-500">At least 6 characters.</p>
            )}
          </div>

          <button
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-200 disabled:cursor-not-allowed disabled:opacity-70"
            disabled={isSubmitting}
            type="submit"
          >
            {isSubmitting ? (
              <>
                <LoaderCircle className="h-4 w-4 animate-spin" />
                {isRegister ? "Creating account…" : "Signing in…"}
              </>
            ) : (
              <>
                {isRegister ? "Create account" : "Sign in"}
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          {isRegister ? "Already have an account?" : "New to PrePilot?"}{" "}
          <Link
            className="font-semibold text-indigo-700 hover:text-indigo-800"
            to={isRegister ? "/login" : "/register"}
            state={location.state}
          >
            {isRegister ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </section>
    </main>
  );
}
