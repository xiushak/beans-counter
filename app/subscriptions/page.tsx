import { chartToday } from "@/lib/charts/ranges";
import { SubscriptionPanel } from "./subscription-panel";
import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  PlanningPage, PlanningUnavailable,
} from "@/components/planning";
import { getSubscriptionsForOwner } from "@/lib/planning/owner";

const title = "Bills & subscriptions";

export default function SubscriptionsPage() {
  return (
    <Suspense fallback={<BeansproutLoading label="Loading bills and subscriptions…" />}>
      <OwnerSubscriptions />
    </Suspense>
  );
}

async function OwnerSubscriptions() {
  const result = await getSubscriptionsForOwner();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "unavailable") {
    return <PlanningPage current="/subscriptions" title={title}><PlanningUnavailable /></PlanningPage>;
  }

  return (
    <PlanningPage current="/subscriptions" title={title} sample={result.source === "fixture"}>
      <SubscriptionPanel today={chartToday()} initial={result.data} sample={result.source === "fixture"} />
    </PlanningPage>
  );
}
