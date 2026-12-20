import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { FloatingLanguageSwitcher } from "./components/LanguageSwitcher";
import { useAuth } from "./context/AuthContext";
import LandingPage from "./pages/LandingPage";
import AuthPage from "./pages/AuthPage";
import PublicVerifyPage from "./pages/PublicVerifyPage";
import OnboardingPage from "./pages/student/OnboardingPage";
import StudentDashboard from "./pages/student/StudentDashboard";
import StudentProfilePage from "./pages/student/StudentProfilePage";
import ProjectsAnalysisPage from "./pages/student/ProjectsAnalysisPage";
import AssessmentsPage from "./pages/student/AssessmentsPage";
import SkillGraphPage from "./pages/student/SkillGraphPage";
import RoadmapPage from "./pages/student/RoadmapPage";
import RagAssistantPage from "./pages/student/RagAssistantPage";
import OpportunitiesPage from "./pages/student/OpportunitiesPage";
import PassportPage from "./pages/student/PassportPage";
import MarketRadarPage from "./pages/student/MarketRadarPage";
import GrowthHubPage from "./pages/student/GrowthHubPage";
import StudentInterviewsPage from "./pages/student/StudentInterviewsPage";
import ExperimentLabPage from "./pages/student/ExperimentLabPage";
import RecruiterDashboard from "./pages/recruiter/RecruiterDashboard";
import RecruiterInterviewsPage from "./pages/recruiter/RecruiterInterviewsPage";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminUsersPage from "./pages/admin/AdminUsersPage";
import AdminAuditPage from "./pages/admin/AdminAuditPage";
import AdminConfigPage from "./pages/admin/AdminConfigPage";
import LiveInterviewRoom from "./pages/shared/LiveInterviewRoom";

function Protected({ roles, children }: { roles: string[]; children: React.ReactElement }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center graph-paper text-ink font-display font-bold text-sm">Loading SkillBridge AI…</div>;
  if (!user) return <Navigate to="/auth" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <>
    <FloatingLanguageSwitcher />
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/verify/:credId" element={<PublicVerifyPage />} />

      {/* Student Portal (Digital Twin & Proof-of-Work Arena removed; Project Analysis + Viva unified) */}
      <Route path="/student/onboarding" element={<Protected roles={["student"]}><OnboardingPage /></Protected>} />
      <Route path="/student" element={<Protected roles={["student"]}><StudentDashboard /></Protected>} />
      <Route path="/student/profile" element={<Protected roles={["student"]}><StudentProfilePage /></Protected>} />
      <Route path="/student/projects" element={<Protected roles={["student"]}><ProjectsAnalysisPage /></Protected>} />
      <Route path="/student/viva" element={<Navigate to="/student/projects?tab=viva" replace />} />
      <Route path="/student/assessments" element={<Protected roles={["student"]}><AssessmentsPage /></Protected>} />
      <Route path="/student/skill-graph" element={<Protected roles={["student"]}><SkillGraphPage /></Protected>} />
      <Route path="/student/roadmap" element={<Protected roles={["student"]}><RoadmapPage /></Protected>} />
      <Route path="/student/rag" element={<Protected roles={["student"]}><RagAssistantPage /></Protected>} />
      <Route path="/student/opportunities" element={<Protected roles={["student"]}><OpportunitiesPage /></Protected>} />
      <Route path="/student/passport" element={<Protected roles={["student"]}><PassportPage /></Protected>} />
      <Route path="/student/radar" element={<Protected roles={["student"]}><MarketRadarPage /></Protected>} />
      <Route path="/student/growth" element={<Protected roles={["student"]}><GrowthHubPage /></Protected>} />
      <Route path="/student/interviews" element={<Protected roles={["student"]}><StudentInterviewsPage /></Protected>} />
      <Route path="/student/lab" element={<Protected roles={["student"]}><ExperimentLabPage /></Protected>} />

      {/* Streamlined Recruiter Portal: ONLY Jobs & ATS + Live Exam */}
      <Route path="/recruiter" element={<Protected roles={["recruiter"]}><RecruiterDashboard /></Protected>} />
      <Route path="/recruiter/jobs" element={<Navigate to="/recruiter" replace />} />
      <Route path="/recruiter/exams" element={<Protected roles={["recruiter"]}><RecruiterInterviewsPage /></Protected>} />
      <Route path="/recruiter/interviews" element={<Navigate to="/recruiter/exams" replace />} />

      {/* Admin Portal */}
      <Route path="/admin" element={<Protected roles={["admin"]}><AdminDashboard /></Protected>} />
      <Route path="/admin/users" element={<Protected roles={["admin"]}><AdminUsersPage /></Protected>} />
      <Route path="/admin/audit" element={<Protected roles={["admin"]}><AdminAuditPage /></Protected>} />
      <Route path="/admin/config" element={<Protected roles={["admin"]}><AdminConfigPage /></Protected>} />

      {/* Shared Live Coding Exam / Practice Sandbox */}
      <Route path="/interview/:interviewId" element={<Protected roles={["student", "recruiter", "admin"]}><LiveInterviewRoom /></Protected>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
