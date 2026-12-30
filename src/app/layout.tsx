import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { navCookieName } from "@/lib/navBar";
import Providers from "@/components/Providers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale } from "@/lib/i18n/dictionaries";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MoneyMind",
  description: "Personal finance and investment tracker",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "MoneyMind",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

/** One viewport tag: edge-to-edge under the system bars, and the keyboard resizes the page
 *  (so bars fixed to the bottom, like the shopping quick-add, stay above it on Android). */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jar = await cookies();
  const cookieLocale = jar.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  // The user's bottom bar, so the first paint already has it (the session is a signed cookie: no database)
  const userId = (await getServerSession(authOptions))?.user?.id;
  const navBar = userId ? jar.get(navCookieName(userId))?.value : undefined;

  return (
    <html lang={locale} className="dark" style={{ colorScheme: "dark" }} suppressHydrationWarning>
      <head>
        {/* System bars match the canvas; the theme script (next line) switches it with the theme */}
        <meta name="theme-color" content="#0e0f11" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <link rel="apple-touch-icon" href="/icon.svg" />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Providers locale={locale} navBar={navBar}>{children}</Providers>
      </body>
    </html>
  );
}
