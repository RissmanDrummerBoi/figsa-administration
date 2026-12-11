import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./auth";
import { AppShell } from "./components/AppShell";
import { LoadingScreen } from "./components/State";
import { LoginPage } from "./pages/LoginPage";
import { PublicLivePage } from "./pages/PublicLivePage";
import { PublicRegistrationPage } from "./pages/PublicRegistrationPage";
import { RegistrationsPage } from "./pages/RegistrationsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { MembersPage } from "./pages/MembersPage";
import { MemberDetailPage } from "./pages/MemberDetailPage";
import { ProvincesPage } from "./pages/ProvincesPage";
import { GeographyPage } from "./pages/GeographyPage";
import { CodesPage } from "./pages/CodesPage";
import { TeamsPage } from "./pages/TeamsPage";
import { TeamDetailPage } from "./pages/TeamDetailPage";
import { PlayersPage } from "./pages/PlayersPage";
import { EventsPage } from "./pages/EventsPage";
import { EventDetailPage } from "./pages/EventDetailPage";
import { ScoresPage } from "./pages/ScoresPage";
import { PaymentsPage } from "./pages/PaymentsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { AdminPage } from "./pages/AdminPage";

export function App() {
  const { loading, admin, setupRequired } = useAuth();
  const location = useLocation();

  if (location.pathname === "/live" || location.pathname.startsWith("/live/")) {
    return <PublicLivePage />;
  }

  if (location.pathname === "/register" || location.pathname.startsWith("/register/")) {
    return <PublicRegistrationPage />;
  }

  if (loading) return <LoadingScreen label="Loading FIGSA…" />;

  if (!admin) {
    return <LoginPage setupRequired={setupRequired} />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/members" element={<MembersPage />} />
        <Route path="/members/:id" element={<MemberDetailPage />} />
        <Route path="/registrations" element={<RegistrationsPage />} />
        <Route path="/provinces" element={<ProvincesPage />} />
        <Route path="/geography" element={<GeographyPage />} />
        <Route path="/codes" element={<CodesPage />} />
        <Route path="/teams" element={<TeamsPage />} />
        <Route path="/teams/:id" element={<TeamDetailPage />} />
        <Route path="/players" element={<PlayersPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/events/:id" element={<EventDetailPage />} />
        <Route path="/scores" element={<ScoresPage />} />
        <Route path="/payments" element={<PaymentsPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}
