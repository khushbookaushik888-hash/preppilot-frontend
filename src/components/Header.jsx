import { useNavigate } from "react-router-dom";
import {
  Menu,
  Briefcase,
  PlusCircle,
  LogOut
} from "lucide-react";
import { useStudent } from "../context/StudentContext";
import { useAuth } from "../hooks/useAuth";

export default function Header({ onMenuClick, title = "Dashboard" }) {
  const { profile, isLiveMLConnected } = useStudent();
  const { logout, user } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-3 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <span className="hidden text-xs font-medium text-slate-600 sm:inline">
          {user?.name}
        </span>
        <button
          aria-label="Log out"
          onClick={() => {
            logout();
            navigate("/login", { replace: true });
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Log out</span>
        </button>

        <button
          onClick={onMenuClick}
          className="p-2 text-slate-600 rounded-lg lg:hidden hover:bg-slate-100 focus:outline-none"
          aria-label="Toggle navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <h1 className="max-w-[95px] truncate text-sm font-bold tracking-tight text-slate-900 sm:max-w-none sm:text-lg">
            {title}
          </h1>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
            <span>Target Role:</span>
            <span className="font-medium text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100 flex items-center gap-1">
              <Briefcase className="w-3 h-3" />
              {profile?.target_role_match || "No target role selected"}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        {/* Live ML status badge */}
        <div
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
            isLiveMLConnected
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-amber-50 text-amber-700 border border-amber-200"
          }`}
          title={
            isLiveMLConnected
              ? "Connected to real Random Forest Model (Model Test-Set Accuracy (12,000 Held-Out Records): 92.89%)"
              : "Prediction unavailable"
          }
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isLiveMLConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
            }`}
          />
          <span className="hidden sm:inline">
            {isLiveMLConnected ? "Live ML Connected" : "Prediction Unavailable"}
          </span>
        </div>

        {/* Action Button */}
        <button
          onClick={() => navigate("/assessment")}
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition hover:bg-indigo-700 sm:px-3"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New Assessment</span>
        </button>
      </div>
    </header>
  );
}
