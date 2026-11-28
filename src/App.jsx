import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { StudentProvider } from "./context/StudentContext";
import { AuthProvider } from "./context/AuthContext";
import Layout from "./components/Layout";
import { GuestOnly, RequireAuth } from "./components/RouteGuards";
import Auth from "./pages/Auth";
import Landing from "./pages/Landing";
import Dashboard from "./pages/Dashboard";
import Assessment from "./pages/Assessment";
import Readiness from "./pages/Readiness";
import Preparation from "./pages/Preparation";
import Companies from "./pages/Companies";
import Profile from "./pages/Profile";
import ResumeReview from "./pages/ResumeReview";
import TargetRole from "./pages/TargetRole";
import InterviewPractice from "./pages/InterviewPractice";
import InterviewHistory from "./pages/InterviewHistory";
import InterviewProgress from "./pages/InterviewProgress";

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <StudentProvider>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route
              path="/login"
              element={<GuestOnly><Auth mode="login" /></GuestOnly>}
            />
            <Route
              path="/register"
              element={<GuestOnly><Auth mode="register" /></GuestOnly>}
            />

            <Route element={<RequireAuth />}>
              <Route element={<Layout />}>
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/resume" element={<ResumeReview />} />
                <Route path="/target-role" element={<TargetRole />} />
                <Route path="/interview-practice" element={<InterviewPractice />} />
                <Route path="/interview-history" element={<InterviewHistory />} />
                <Route path="/interview-progress" element={<InterviewProgress />} />
                <Route path="/assessment" element={<Assessment />} />
                <Route path="/readiness" element={<Readiness />} />
                <Route path="/preparation" element={<Preparation />} />
                <Route path="/companies" element={<Companies />} />
                <Route path="/profile" element={<Profile />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </StudentProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;