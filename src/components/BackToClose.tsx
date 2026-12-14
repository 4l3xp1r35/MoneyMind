"use client";

import { useDialog } from "@/hooks/useDialog";

/**
 * Drop inside any overlay that isn't built on <Sheet>: the phone's Back button and Escape close it.
 * Renders nothing.
 */
export default function BackToClose({ onClose }: { onClose: () => void }) {
  useDialog(onClose);
  return null;
}
