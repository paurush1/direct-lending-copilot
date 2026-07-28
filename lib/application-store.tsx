"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { deriveApplications, normalizeApplications, seedApplications } from "@/lib/demo-data";
import type {
  ActionStatus,
  ApplicationWorkspace,
  BaseApplication,
  DataSource,
  DataSourceState,
  ManualApplicationInput,
} from "@/lib/types";
import { createImportedApplication } from "@/lib/demo-data";

const storageKey = "direct-lending-copilot-v0.2";

interface StoredState {
  applications: BaseApplication[];
  source: DataSource;
  lastImportTime: string | null;
}

interface ApplicationStoreValue {
  applications: ApplicationWorkspace[];
  rawApplications: BaseApplication[];
  hydrated: boolean;
  dataSource: DataSourceState;
  integrationStatus: Record<string, unknown> | null;
  refreshIntegratedApplication: () => Promise<void>;
  createApplication: (input: ManualApplicationInput) => void;
  importApplications: (applications: BaseApplication[], source: DataSource) => void;
  updateActionStatus: (
    applicationId: string,
    actionId: string,
    status: ActionStatus,
  ) => void;
  resetToSynthetic: () => void;
}

const ApplicationStore = createContext<ApplicationStoreValue | null>(null);

function buildDefaultState(): StoredState {
  return {
    applications: normalizeApplications(seedApplications),
    source: "Synthetic demo data",
    lastImportTime: null,
  };
}

function refreshSyntheticApplications(applications: BaseApplication[]) {
  const retainedApplications = applications.filter(
    (application) => application.sourceTag && application.sourceTag !== "Synthetic demo data",
  );

  return normalizeApplications([
    ...retainedApplications,
    ...seedApplications,
  ]);
}

function normalizeStoredState(state: StoredState): StoredState {
  const applications = state.applications.some(
    (application) => application.sourceTag === "Synthetic demo data",
  )
    ? refreshSyntheticApplications(state.applications)
    : normalizeApplications(state.applications);

  return {
    ...state,
    applications,
  };
}

function mergeIntegratedApplications(
  applications: BaseApplication[],
  integratedApplications: BaseApplication[],
) {
  if (integratedApplications.length === 0) {
    return applications;
  }

  const integratedIds = new Set(integratedApplications.map((application) => application.id));

  return normalizeApplications([
    ...integratedApplications,
    ...applications.filter((application) => !integratedIds.has(application.id)),
  ]);
}

export function ApplicationStoreProvider({ children }: { children: ReactNode }) {
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const [state, setState] = useState<StoredState>(() => {
    if (typeof window === "undefined") {
      return buildDefaultState();
    }

    const saved = window.localStorage.getItem(storageKey);
    if (!saved) {
      return buildDefaultState();
    }

    try {
      return normalizeStoredState(JSON.parse(saved) as StoredState);
    } catch {
      return buildDefaultState();
    }
  });
  const [integratedApplications, setIntegratedApplications] = useState<BaseApplication[]>([]);
  const [integrationStatus, setIntegrationStatus] = useState<Record<string, unknown> | null>(null);

  const refreshIntegratedApplication = useCallback(async () => {
    const statusResponse = await fetch("/api/integrations/status", { cache: "no-store" });
    const status = await statusResponse.json();
    setIntegrationStatus(status);

    if (!statusResponse.ok || status.counts?.applications === 0) {
      setIntegratedApplications([]);
      return;
    }

    const applicationResponse = await fetch(
      "/api/integrations/applications/APP-INTEGRATION-DEMO-001",
      { cache: "no-store" },
    );

    if (!applicationResponse.ok) {
      setIntegratedApplications([]);
      return;
    }

    const payload = await applicationResponse.json();

    if (payload.application) {
      setIntegratedApplications([payload.application as BaseApplication]);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    window.localStorage.setItem(storageKey, JSON.stringify(state));
  }, [hydrated, state]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    const refreshTimer = window.setTimeout(() => {
      void refreshIntegratedApplication();
    }, 0);

    return () => window.clearTimeout(refreshTimer);
  }, [hydrated, refreshIntegratedApplication]);

  const value = useMemo<ApplicationStoreValue>(() => {
    const rawApplications = mergeIntegratedApplications(state.applications, integratedApplications);
    const applications = deriveApplications(rawApplications);

    return {
      applications,
      rawApplications,
      hydrated,
      dataSource: {
        source:
          integratedApplications.length > 0
            ? "Synthetic demo data"
            : state.source,
        lastImportTime: state.lastImportTime,
        applicationCount: applications.length,
      },
      integrationStatus,
      refreshIntegratedApplication,
      createApplication(input) {
        setState((current) => ({
          applications: normalizeApplications([
            createImportedApplication(input, "Manual entry"),
            ...current.applications,
          ]),
          source: "Manual entry",
          lastImportTime: new Date().toISOString(),
        }));
      },
      importApplications(applicationsToImport, source) {
        setState((current) => ({
          applications: normalizeApplications([
            ...applicationsToImport,
            ...current.applications,
          ]),
          source,
          lastImportTime: new Date().toISOString(),
        }));
      },
      updateActionStatus(applicationId, actionId, status) {
        setState((current) => ({
          ...current,
          applications: current.applications.map((application) =>
            application.id === applicationId
              ? {
                  ...application,
                  actionOverrides: {
                    ...application.actionOverrides,
                    [actionId]: status,
                  },
                }
              : application,
          ),
        }));
      },
      resetToSynthetic() {
        setState(buildDefaultState());
      },
    };
  }, [hydrated, integratedApplications, integrationStatus, refreshIntegratedApplication, state]);

  return (
    <ApplicationStore.Provider value={value}>{children}</ApplicationStore.Provider>
  );
}

export function useApplicationStore() {
  const context = useContext(ApplicationStore);
  if (!context) {
    throw new Error("useApplicationStore must be used inside ApplicationStoreProvider");
  }

  return context;
}
