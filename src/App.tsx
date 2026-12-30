import { QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { AuthProvider, useAuth } from "./hooks/use-auth";
import { PlanProvider } from "./hooks/use-plan";
import { Toaster } from "@/components/ui/toaster";
import NotFound from "@/pages/not-found";
import AuthPage, { UpdatePasswordScreen } from "@/pages/auth-page";
import { ProtectedRoute } from "./lib/protected-route";
import HomePage from "@/pages/home-page";
import DreamsPage from "@/pages/dreams-page";
import GoalsPage from "@/pages/goals-page";
import HabitsPage from "@/pages/habits-page";
import RewardsPage from "@/pages/rewards-page";
import SettingsPage from "@/pages/settings-page";
import DeleteAccountPage from "@/pages/delete-account-page";
import CoachPage from "@/pages/coach-page";
import MainLayout from "./components/layouts/main-layout";
import { FEATURES } from "@/lib/channel";
import { takeDeleteAfterLogin } from "@/lib/delete-account";

function Router() {
  return (
    <Switch>
      <Route path="/auth" component={AuthPage} />
      {/* S75: public, linked from Google Play. */}
      <Route path="/delete-account" component={DeleteAccountPage} />
      <ProtectedRoute path="/" component={HomePage} />
      <ProtectedRoute path="/dreams" component={DreamsPage} />
      <ProtectedRoute path="/goals" component={GoalsPage} />
      <ProtectedRoute path="/rewards" component={RewardsPage} />
      <ProtectedRoute path="/habits" component={HabitsPage} />
      {/* Coach is dev-only until it is ready (src/lib/channel.ts). */}
      {FEATURES.coach && <ProtectedRoute path="/coach" component={CoachPage} />}
      <ProtectedRoute path="/settings" component={SettingsPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function AppContent() {
  const { passwordRecovery, user } = useAuth();
  const [, setLocation] = useLocation();

  // S75: came from the public "delete account" page to log in → take them back
  // (here, not in AuthPage: Google sign-in returns to "/").
  useEffect(() => {
    if (user && takeDeleteAfterLogin()) setLocation("/delete-account");
  }, [user, setLocation]);

  // After following a reset link, force the "set a new password" screen
  // instead of dropping the recovery session straight into the app.
  if (passwordRecovery) {
    return <UpdatePasswordScreen />;
  }

  return (
    <MainLayout>
      <Router />
    </MainLayout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <PlanProvider>
          <AppContent />
          <Toaster />
        </PlanProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;