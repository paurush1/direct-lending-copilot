import { ApplicationsWorkbench } from "@/components/applications-workbench";

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = await searchParams;
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;

  return (
    <ApplicationsWorkbench
      initialQuery={{
        view: first(resolved.view),
        search: first(resolved.search),
        stage: first(resolved.stage),
        purpose: first(resolved.purpose),
        owner: first(resolved.owner),
        source: first(resolved.source),
        updated: first(resolved.updated),
        blocker: first(resolved.blocker),
        driver: first(resolved.driver),
        segment: first(resolved.segment),
        theme: first(resolved.theme),
      }}
    />
  );
}
