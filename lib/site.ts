export const appName = "Direct Lending Copilot";

export const safetyDisclaimer =
  "This product prepares application-readiness and customer-support materials. It does not make credit decisions. Human review and lender policy validation are required.";

export const safetyNotes = [
  "No real customer data is used.",
  "Demo data is synthetic.",
  "No outbound communications are sent from the app.",
  "No live lender integrations are configured.",
  "Customer communications are drafts and must be reviewed before use.",
] as const;

export const navigation = [
  { href: "/", label: "Overview" },
  { href: "/copilot", label: "Ask Copilot" },
  { href: "/applications", label: "Applications Workbench" },
  { href: "/queue", label: "Intervention Queue" },
  { href: "/upload", label: "Upload Centre" },
  { href: "/insights", label: "CX Insights" },
  { href: "/metrics", label: "Metrics Dashboard" },
  { href: "/systems", label: "Connected Systems" },
  { href: "/settings", label: "Settings" },
] as const;
