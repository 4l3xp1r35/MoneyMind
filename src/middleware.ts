import { withAuth } from "next-auth/middleware";

export default withAuth({
  callbacks: {
    authorized: ({ token }) => !!token,
  },
  pages: {
    signIn: "/login",
  },
});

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
