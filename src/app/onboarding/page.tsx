import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getOnboardingStep } from "@/lib/onboarding";
import { prisma } from "@/lib/prisma";
import OnboardingWizard from "./OnboardingWizard";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ restart?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  // ?restart=1 (from Settings → Getting started) reopens the setup even when it's complete
  const restart = (await searchParams).restart === "1";
  const step = await getOnboardingStep(userId);
  if (!step && !restart) redirect("/dashboard");

  const [categories, wallets] = await Promise.all([
    prisma.category.findMany({ where: { userId }, select: { name: true, direction: true } }),
    prisma.wallet.findMany({ where: { userId }, select: { name: true, icon: true }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }),
  ]);

  return (
    <OnboardingWizard
      initialStep={step ?? "categories"}
      restart={restart && !step}
      existingCategories={categories}
      existingAccounts={wallets}
    />
  );
}
