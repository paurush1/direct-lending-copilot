"use client";

import { ui } from "@/lib/ui";

export function DownloadButton({
  value,
  filename,
  label = "Download",
}: {
  value: string;
  filename: string;
  label?: string;
}) {
  function handleDownload() {
    const blob = new Blob([value], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      className={ui.buttonPrimary}
    >
      {label}
    </button>
  );
}
