"use client";

import { useSyncExternalStore } from "react";

/* Renders its children only in the browser (wallet state and local history do not exist on the server). */
const noop = () => () => {};
export function ClientOnly({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  const client = useSyncExternalStore(noop, () => true, () => false);
  return <>{client ? children : fallback}</>;
}
