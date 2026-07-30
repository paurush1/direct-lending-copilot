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

import { deriveApplications } from "@/lib/demo-data";
import {
  getDisplayedApplication as selectDisplayedApplication,
  getDisplayedApplications as selectDisplayedApplications,
  getSimulationResult as selectSimulationResult,
  isSimulationActive as selectIsSimulationActive,
  type ActiveRuleSimulation,
  type DisplayedApplication,
} from "@/lib/rules/simulation-display";
import type {
  ActionStatus,
  ApplicationWorkspace,
  BaseApplication,
  DataSource,
  DataSourceState,
  ManualApplicationInput,
} from "@/lib/types";
import { createImportedApplication } from "@/lib/demo-data";

interface StoredState {
  applications: BaseApplication[];
  source: DataSource;
  lastImportTime: string | null;
}

interface ApplicationStoreValue {
  applications: ApplicationWorkspace[];
  activeRuleSimulation: ActiveRuleSimulation | null;
  displayedApplications: DisplayedApplication[];
  rawApplications: BaseApplication[];
  hydrated: boolean;
  dataSource: DataSourceState;
  integrationStatus: Record<string, unknown> | null;
  refreshIntegratedApplication: () => Promise<void>;
  activateRuleSimulation: (simulation: ActiveRuleSimulation) => void;
  clearRuleSimulation: () => void;
  getDisplayedApplications: () => DisplayedApplication[];
  getDisplayedApplication: (applicationId: string) => DisplayedApplication | null;
  getSimulationResult: (applicationId: string) => ActiveRuleSimulation["resultsByApplicationId"][string] | null;
  isSimulationActive: () => boolean;
  createApplication: (input: ManualApplicationInput) => Promise<void>;
  importApplications: (applications: BaseApplication[], source: DataSource, rawRows?: Array<Record<string, unknown>>) => Promise<void>;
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
    applications: [],
    source: "Uploaded JSON",
    lastImportTime: null,
  };
}

function mergeIntegratedApplications(
  applications: BaseApplication[],
  integratedApplications: BaseApplication[],
) {
  const integratedIds = new Set(integratedApplications.map((application) => application.id));

  return [
    ...integratedApplications,
    ...applications.filter((application) => !integratedIds.has(application.id)),
  ];
}

export function ApplicationStoreProvider({ children }: { children: ReactNode }) {
  const hydrated = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false,
  );
  const [state, setState] = useState<StoredState>(() => {
    return buildDefaultState();
  });
  const [integratedApplications, setIntegratedApplications] = useState<BaseApplication[]>([]);
  const [integrationStatus, setIntegrationStatus] = useState<Record<string, unknown> | null>(null);
  const [activeRuleSimulation, setActiveRuleSimulation] = useState<ActiveRuleSimulation | null>(null);

  const refreshIntegratedApplication = useCallback(async () => {
    const statusResponse = await fetch("/api/integrations/status", { cache: "no-store" });
    const status = await statusResponse.json();
    setIntegrationStatus(status);

    if (!statusResponse.ok) {
      setIntegratedApplications([]);
      return;
    }

    const applicationResponse = await fetch("/api/integrations/applications", {
      cache: "no-store",
    });

    if (!applicationResponse.ok) {
      setIntegratedApplications([]);
      return;
    }

    const payload = await applicationResponse.json();

    if (Array.isArray(payload.applications)) {
      setIntegratedApplications(payload.applications as BaseApplication[]);
    }
  }, []);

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
    const displayedApplications = selectDisplayedApplications(applications, activeRuleSimulation);

    return {
      applications,
      activeRuleSimulation,
      displayedApplications,
      rawApplications,
      hydrated,
      dataSource: {
        source:
          integratedApplications.length > 0
            ? "Uploaded JSON"
            : state.source,
        lastImportTime: state.lastImportTime,
        applicationCount: applications.length,
      },
      integrationStatus,
      refreshIntegratedApplication,
      activateRuleSimulation(simulation) {
        setActiveRuleSimulation(simulation);
      },
      clearRuleSimulation() {
        setActiveRuleSimulation(null);
      },
      getDisplayedApplications() {
        return displayedApplications;
      },
      getDisplayedApplication(applicationId) {
        return selectDisplayedApplication(applications, applicationId, activeRuleSimulation);
      },
      getSimulationResult(applicationId) {
        return selectSimulationResult(activeRuleSimulation, applicationId);
      },
      isSimulationActive() {
        return selectIsSimulationActive(activeRuleSimulation);
      },
      async createApplication(input) {
        const application = createImportedApplication(input, "Manual entry");
        const response = await fetch("/api/imports", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            source: "Manual entry",
            applications: [application],
            rawRows: [input as unknown as Record<string, unknown>],
          }),
        });

        if (!response.ok) {
          throw new Error("Supabase manual application import failed.");
        }
        const payload = await response.json();

        if (!payload.committed) {
          throw new Error("Supabase manual application import did not commit.");
        }

        await refreshIntegratedApplication();
        setState((current) => ({
          ...current,
          source: "Manual entry",
          lastImportTime: new Date().toISOString(),
        }));
      },
      async importApplications(applicationsToImport, source, rawRows) {
        const response = await fetch("/api/imports", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            source,
            applications: applicationsToImport,
            rawRows,
          }),
        });

        if (!response.ok) {
          throw new Error("Supabase file import failed.");
        }
        const payload = await response.json();

        if (!payload.committed) {
          throw new Error("Supabase file import did not commit.");
        }

        await refreshIntegratedApplication();
        setState((current) => ({
          ...current,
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
  }, [
    activeRuleSimulation,
    hydrated,
    integratedApplications,
    integrationStatus,
    refreshIntegratedApplication,
    state,
  ]);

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
