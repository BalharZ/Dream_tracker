import { createContext, ReactNode, useCallback, useContext, useState } from "react";
import { PaywallDialog, type PaywallReason } from "@/components/plan/paywall-dialog";
import { FEATURES } from "@/lib/channel";

/**
 * Free / Pro plans (S57, docs/MONETIZATION.md §1).
 *
 * Until payments exist (S66) the plan comes from a TEST switch in Settings,
 * stored in this browser only. S66 replaces `readTestPlan` with the
 * `entitlements` table written by the RevenueCat webhook — everything else
 * (limits, paywall, isPro checks) stays the same.
 */
export type Plan = "free" | "pro" | "pro_ai";

// Free is a trial, not a full app (owner, 2026-11-13): goals count top-level
// goals (subgoals are free), habits count active (non-archived) ones.
export const FREE_LIMITS = { dreams: 2, goals: 4, rewards: 3, habits: 3, historyDays: 90 } as const;

export type LimitedKind = "dreams" | "goals" | "rewards" | "habits";

const LIMIT_REASON: Record<LimitedKind, PaywallReason> = {
  dreams: "dream-limit",
  goals: "goal-limit",
  rewards: "reward-limit",
  habits: "habit-limit",
};

const TEST_PLAN_KEY = "ns-test-plan";

function readTestPlan(): Plan {
  try {
    const v = localStorage.getItem(TEST_PLAN_KEY);
    if (v === "pro_ai") return FEATURES.aiPlan ? v : "pro";
    return v === "pro" ? v : "free";
  } catch {
    return "free";
  }
}

type PlanContextValue = {
  plan: Plan;
  isPro: boolean;
  hasAI: boolean;
  setTestPlan: (plan: Plan) => void;
  openPaywall: (reason: PaywallReason) => void;
  /** True when a free user may still add one more; otherwise opens the paywall. */
  allowCreate: (kind: LimitedKind, currentCount: number) => boolean;
};

const PlanContext = createContext<PlanContextValue | null>(null);

export function PlanProvider({ children }: { children: ReactNode }) {
  const [plan, setPlan] = useState<Plan>(readTestPlan);
  const [paywall, setPaywall] = useState<PaywallReason | null>(null);

  const setTestPlan = useCallback((next: Plan) => {
    try {
      localStorage.setItem(TEST_PLAN_KEY, next);
    } catch {
      // Private mode: the switch just lasts for this session.
    }
    setPlan(next);
  }, []);

  const isPro = plan !== "free";

  const allowCreate = useCallback(
    (kind: LimitedKind, currentCount: number) => {
      if (isPro || currentCount < FREE_LIMITS[kind]) return true;
      setPaywall(LIMIT_REASON[kind]);
      return false;
    },
    [isPro],
  );

  return (
    <PlanContext.Provider
      value={{ plan, isPro, hasAI: plan === "pro_ai", setTestPlan, openPaywall: setPaywall, allowCreate }}
    >
      {children}
      <PaywallDialog reason={paywall} onClose={() => setPaywall(null)} />
    </PlanContext.Provider>
  );
}

export function usePlan() {
  const ctx = useContext(PlanContext);
  if (!ctx) throw new Error("usePlan must be used within a PlanProvider");
  return ctx;
}
