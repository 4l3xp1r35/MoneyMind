import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import Sidebar from "@/components/layout/Sidebar";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // First-time users must set up their categories before using the app
  const session = await getServerSession(authOptions);
  if (session?.user?.id) {
    const count = await prisma.category.count({ where: { userId: session.user.id } });
    if (count === 0) redirect("/onboarding");
  }

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      <Sidebar />
      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </div>
  );
}
