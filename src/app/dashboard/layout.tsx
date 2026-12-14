import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import AppShell from "@/components/layout/AppShell";
import { authOptions } from "@/lib/auth";
import { getOnboardingStep } from "@/lib/onboarding";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // First-time users must set up categories and accounts before using the app
  const session = await getServerSession(authOptions);
  if (session?.user?.id && (await getOnboardingStep(session.user.id))) redirect("/onboarding");

  return <AppShell>{children}</AppShell>;
}
