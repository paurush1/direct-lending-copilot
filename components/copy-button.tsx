"use client";

import { useState } from "react";
import { ui } from "@/lib/ui";

export function CopyButton({
  value,
  label = "Copy",
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={ui.buttonSecondary}
    >
      {copied ? "Copied" : label}
    </button>
  );
}
