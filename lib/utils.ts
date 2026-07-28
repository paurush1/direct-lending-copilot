import { today } from "@/lib/types";

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatPercent(value: number) {
  return `${Math.round(value)}%`;
}

export function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(date));
}

export function average(values: number[]) {
  if (!values.length) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function median(values: number[]) {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }

  return sorted[middle];
}

export function percentile(values: number[], percentileValue: number) {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentileValue / 100) * sorted.length) - 1),
  );

  return sorted[index];
}

export function toSentenceCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function daysSince(date: string) {
  return Math.max(
    0,
    Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(date)) / 86400000),
  );
}

export function parseDateInput(value: string): Date {
  const dateOnlyMatch = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = value.includes("T")
    ? new Date(value)
    : new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date value: ${value}`);
  }

  if (dateOnlyMatch && parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`Invalid date value: ${value}`);
  }

  return parsed;
}

export function subtractDays(date: string, days: number) {
  const output = parseDateInput(date);
  output.setUTCDate(output.getUTCDate() - days);
  return output.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number) {
  const output = parseDateInput(date);
  output.setUTCDate(output.getUTCDate() + days);
  return output.toISOString().slice(0, 10);
}

export function countBy<T>(values: T[], keyFn: (value: T) => string) {
  return values.reduce<Record<string, number>>((accumulator, value) => {
    const key = keyFn(value);
    accumulator[key] = (accumulator[key] ?? 0) + 1;
    return accumulator;
  }, {});
}

export function unique<T>(values: T[]) {
  return [...new Set(values)];
}
