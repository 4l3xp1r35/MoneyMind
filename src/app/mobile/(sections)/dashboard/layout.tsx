import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getOnboardingStep } from "@/lib/onboarding";

export default async function MobileDashboardLayout({ children }: { children: React.ReactNode }) {
  // Same rule as the desktop dashboard: first-time users set up categories and accounts first
  const session = await getServerSession(authOptions);
  if (session?.user?.id && (await getOnboardingStep(session.user.id))) redirect("/onboarding");
  return <>{children}</>;
}
