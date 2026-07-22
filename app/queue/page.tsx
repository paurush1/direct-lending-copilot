import { InterventionQueuePage } from "@/components/intervention-queue";

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolved = await searchParams;
  const queue = Array.isArray(resolved.queue) ? resolved.queue[0] : resolved.queue;

  return <InterventionQueuePage queueFilter={queue} />;
}
