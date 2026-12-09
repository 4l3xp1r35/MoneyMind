import MobileScreen from "@/components/mobile/MobileScreen";

/** Sections whose screen is shared with the desktop app, framed for the phone. */
export default function MobileSectionsLayout({ children }: { children: React.ReactNode }) {
  return <MobileScreen>{children}</MobileScreen>;
}
