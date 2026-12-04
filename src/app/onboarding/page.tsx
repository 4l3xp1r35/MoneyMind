import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getOnboardingStep } from "@/lib/onboarding";
import OnboardingWizard from "./OnboardingWizard";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");

  const step = await getOnboardingStep(session.user.id);
  if (!step) redirect("/dashboard");

  return <OnboardingWizard initialStep={step} />;
}
