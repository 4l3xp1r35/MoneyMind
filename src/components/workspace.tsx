"use client";

import { createContext, useContext } from "react";
import { familiesFor, modulesFor, type WorkspaceKind } from "@/lib/modules";

/**
 * The active workspace. Today there is one ("personal") and no provider is needed: the default applies.
 * When a business workspace exists, a provider near the root sets it, and every surface that reads
 * `useWorkspace()` (navigation, dashboard, global actions) follows without further changes.
 */
const WorkspaceContext = createContext<WorkspaceKind>("personal");
export const WorkspaceProvider = WorkspaceContext.Provider;

export function useWorkspace() {
  const kind = useContext(WorkspaceContext);
  return { kind, modules: modulesFor(kind), families: familiesFor(kind) };
}
