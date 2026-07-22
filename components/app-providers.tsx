"use client";

import type { ReactNode } from "react";

import { ApplicationStoreProvider } from "@/lib/application-store";

export function AppProviders({ children }: { children: ReactNode }) {
  return <ApplicationStoreProvider>{children}</ApplicationStoreProvider>;
}
