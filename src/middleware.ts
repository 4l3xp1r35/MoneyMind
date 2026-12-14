import { NextResponse } from "next/server";
import { withAuth } from "next-auth/middleware";
import { isPhoneRequest, VIEW_COOKIE } from "@/lib/device";
import { toMobileHref } from "@/lib/mobileRoutes";

export default withAuth(
  function middleware(req) {
    const { pathname, searchParams } = req.nextUrl;

    // ?view=desktop / ?view=phone switch the remembered choice
    const view = searchParams.get("view");
    if (view === "desktop" || view === "phone") {
      const clean = req.nextUrl.clone();
      clean.searchParams.delete("view");
      const target = view === "phone" && !pathname.startsWith("/mobile") ? new URL(toMobileHref(clean.pathname + clean.search), req.url) : clean;
      const res = NextResponse.redirect(target);
      if (view === "desktop") res.cookies.set(VIEW_COOKIE, "desktop", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
      else res.cookies.delete(VIEW_COOKIE);
      return res;
    }

    // Phones get the phone app: every desktop page has a /mobile twin
    if (!pathname.startsWith("/mobile") && req.cookies.get(VIEW_COOKIE)?.value !== "desktop" && isPhoneRequest(req.headers)) {
      const here = pathname + req.nextUrl.search;
      const target = toMobileHref(here);
      if (target !== here) return NextResponse.redirect(new URL(target, req.url));
    }
    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token }) => !!token,
    },
    pages: {
      signIn: "/login",
    },
  },
);

export const config = {
  // Every logged-in page. (API routes check the session themselves.)
  // `/x/:path*` also matches `/x` itself.
  matcher: [
    "/dashboard/:path*",
    "/transactions/:path*",
    "/budget/:path*",
    "/goals/:path*",
    "/debts/:path*",
    "/investments/:path*",
    "/vehicles/:path*",
    "/shopping/:path*",
    "/wallets/:path*",
    "/reports/:path*",
    "/settings/:path*",
    "/onboarding/:path*",
    "/mobile/:path*",
  ],
};
