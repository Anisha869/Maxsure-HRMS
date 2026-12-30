import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function initials(name?: string | null): string {
  if (!name) return "U";
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || "")
    .join("");
}

export function humanize(value?: string | null): string {
  if (!value) return "—";
  return value
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function statusVariant(
  status?: string | null,
): "default" | "success" | "warning" | "danger" | "info" | "muted" {
  const s = (status || "").toUpperCase();
  if (
    [
      "ACTIVE",
      "APPROVED",
      "OPEN",
      "COMPLETED",
      "PAID",
      "VERIFIED",
      "CLEARED",
      "PRESENT",
      "ACCEPTED",
      "JOINED",
      "SELECTED",
      "OUTSTANDING",
      "EXCEEDS",
      "ON_TRACK",
      "STRONG_HIRE",
      "HIRE",
      "ASSIGNED",
    ].includes(s)
  )
    return "success";
  if (
    [
      "PENDING",
      "PENDING_HR",
      "PENDING_DEPT_HEAD",
      "MANAGER_APPROVED",
      "PROBATION",
      "IN_PROGRESS",
      "VERIFICATION",
      "READY_TO_ACTIVATE",
      "LATE",
      "HALF_DAY",
      "SENT",
      "NEGOTIATING",
      "INTERVIEWING",
      "SHORTLISTED",
      "SCREENED",
      "CALCULATED",
      "PENDING_APPROVAL",
      "SELF_PENDING",
      "MANAGER_PENDING",
      "SUBMITTED",
      "IN_CLEARANCE",
      "ON_NOTICE",
      "HOLD",
      "AT_RISK",
      "MEDIUM",
      "HIGH",
    ].includes(s)
  )
    return "warning";
  if (
    [
      "REJECTED",
      "ABSENT",
      "FAILED",
      "DECLINED",
      "NO_HIRE",
      "TERMINATED",
      "EXPIRED",
      "ISSUES_FOUND",
      "URGENT",
      "NEEDS_IMPROVEMENT",
      "BEHIND",
      "DEACTIVATED",
    ].includes(s)
  )
    return "danger";
  if (["WORK_FROM_HOME", "OFFER_SENT", "OFFER_ACCEPTED", "AVAILABLE", "SCHEDULED", "MEETS"].includes(s))
    return "info";
  return "muted";
}
