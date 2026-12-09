"use client";

import { useCallback } from "react";
import { usePathname } from "next/navigation";
import { isMobilePath, toMobileHref } from "@/lib/mobileRoutes";

/**
 * Links inside screens shared by desktop and phone: on a /mobile page they point at the
 * phone version of the target, so navigating never drops the user back into the desktop layout.
 */
export function useAppHref() {
  const mobile = isMobilePath(usePathname());
  return useCallback((href: string) => (mobile ? toMobileHref(href) : href), [mobile]);
}
