"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Building2,
  Briefcase,
  UserPlus,
  Users,
  CalendarClock,
  Wallet,
  Target,
  GraduationCap,
  LogOut,
  BarChart3,
  Sparkles,
  HeartHandshake,
  Shield,
  ShieldOff,
  Bell,
  Menu,
  X,
  CheckCheck,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { formatRoleLabel } from "@/types";
import { cn, formatDateTime, initials } from "@/lib/utils";
import { Badge, Button, LoadingSpinner } from "@/components/ui/primitives";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  /** User must possess ANY of these permission codes (SUPER_ADMIN bypasses) */
  anyPerm?: string[];
}

/**
 * Dynamic, permission-driven sidebar navigation.
 * No user receives access to modules outside their assigned permissions!
 */
const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard, anyPerm: ["analytics.dashboard.view"] },
  { label: "Organization", href: "/organization", icon: Building2, anyPerm: ["organization.company.view"] },
  {
    label: "Recruitment",
    href: "/recruitment",
    icon: Briefcase,
    anyPerm: [
      "recruitment.requisitions.view",
      "recruitment.candidates.view",
      "recruitment.interviews.view",
      "recruitment.offers.view",
      "recruitment.internal_jobs.view",
    ],
  },
  {
    label: "Onboarding",
    href: "/onboarding",
    icon: UserPlus,
    anyPerm: ["onboarding.records.view"],
  },
  {
    label: "Employees & Assets",
    href: "/employees",
    icon: Users,
    anyPerm: ["employees.profile.view", "assets.inventory.view", "assets.requests.view"],
  },
  {
    label: "Attendance & Leave",
    href: "/attendance",
    icon: CalendarClock,
    anyPerm: ["attendance.self.use", "attendance.records.view", "leave.self.apply", "leave.requests.view"],
  },
  {
    label: "Payroll & Salary",
    href: "/payroll",
    icon: Wallet,
    anyPerm: ["payroll.payslips.self_view", "payroll.payslips.view_all", "payroll.runs.view", "payroll.structures.view"],
  },
  {
    label: "Performance",
    href: "/performance",
    icon: Target,
    anyPerm: ["performance.self.view", "performance.team.view", "performance.goals.manage"],
  },
  {
    label: "Induction & L&D",
    href: "/learning",
    icon: GraduationCap,
    anyPerm: ["learning.self.view", "learning.courses.manage", "learning.team.view"],
  },
  {
    label: "Exit Management",
    href: "/exit",
    icon: LogOut,
    anyPerm: ["exit.self.resign", "exit.requests.view", "exit.clearance.it", "exit.clearance.finance", "exit.clearance.hr", "exit.clearance.manager"],
  },
  {
    label: "Analytics & Reports",
    href: "/analytics",
    icon: BarChart3,
    anyPerm: ["analytics.hr.view", "analytics.team.view", "analytics.finance.view", "analytics.it.view"],
  },
  {
    label: "Engagement & Tasks",
    href: "/engagement",
    icon: HeartHandshake,
    anyPerm: ["engagement.self.view", "engagement.tasks.manage", "engagement.announcements.manage"],
  },
  {
    label: "AI HR Assistant",
    href: "/assistant",
    icon: Sparkles,
    anyPerm: ["ai.assistant.use"],
  },
  {
    label: "RBAC & Audit",
    href: "/settings",
    icon: Shield,
    anyPerm: ["rbac.roles.view", "rbac.users.view", "audit.logs.view", "employees.profile.create"],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout, hasAnyPermission } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (user) {
      api
        .get("/engagement/notifications")
        .then((d) => setNotifications(Array.isArray(d) ? d : []))
        .catch(() => {});
    }
  }, [user, pathname]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <LoadingSpinner label="Loading NexusHRMS workspace..." />
      </div>
    );
  }
  if (!user) return null;

  const isNavAllowed = (item: NavItem) => {
    if (!item.anyPerm || item.anyPerm.length === 0) return true;
    return hasAnyPermission(...item.anyPerm);
  };

  const visibleNav = NAV_ITEMS.filter(isNavAllowed).map((item) => {
    // Role-specific friendly labels so Employee / Interviewer / IT / Finance see tailored menus
    const isEmployeeOnly = user.roles.length === 1 && user.roles[0] === "EMPLOYEE";
    const isInterviewerOnly = user.roles.length === 1 && user.roles[0] === "INTERVIEWER";
    const isItOnly = user.roles.length === 1 && user.roles[0] === "IT_TEAM";
    const isManagerOnly = user.roles.length === 1 && user.roles[0] === "DEPARTMENT_MANAGER";
    if (isEmployeeOnly) {
      if (item.href === "/attendance") return { ...item, label: "My Attendance & Leave" };
      if (item.href === "/payroll") return { ...item, label: "My Payslips" };
      if (item.href === "/performance") return { ...item, label: "My Performance" };
      if (item.href === "/learning") return { ...item, label: "My Training" };
      if (item.href === "/recruitment") return { ...item, label: "Internal Jobs" };
      if (item.href === "/exit") return { ...item, label: "Resignation" };
    }
    if (isInterviewerOnly && item.href === "/recruitment") return { ...item, label: "My Interviews" };
    if (isItOnly && item.href === "/employees") return { ...item, label: "IT Assets & Requests" };
    if (isItOnly && item.href === "/settings") return { ...item, label: "Accounts" };
    if (isManagerOnly && item.href === "/employees") return { ...item, label: "My Team" };
    if (user.roles.includes("HR_ADMIN") && !user.roles.includes("SUPER_ADMIN") && item.href === "/settings") {
      return { ...item, label: "User Approvals" };
    }
    return item;
  });

  // Route-level guard: block manual URL entry to unauthorized modules!
  const activeRouteItem = NAV_ITEMS.find((i) =>
    i.href === "/" ? pathname === "/" : pathname.startsWith(i.href),
  );
  const routeAllowed = !activeRouteItem || isNavAllowed(activeRouteItem);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const markAllRead = async () => {
    await api.patch("/engagement/notifications/read-all").catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-slate-950 text-slate-300 flex flex-col transition-transform duration-200",
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-800/80">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-blue-600 text-white font-bold flex items-center justify-center shadow">
              N
            </div>
            <div>
              <p className="text-sm font-bold text-white leading-none">NexusHRMS</p>
              <p className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[140px]">
                {user.company?.name || "Enterprise HRMS"}
              </p>
            </div>
          </Link>
          <button
            className="lg:hidden text-slate-400 hover:text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5 scrollbar-thin">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-400 hover:bg-slate-800/80 hover:text-white",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800/80">
          <Link
            href="/account"
            onClick={() => setSidebarOpen(false)}
            className="rounded-xl bg-slate-900 hover:bg-slate-800 transition-colors p-3 flex items-center gap-2.5 border border-slate-800"
            title="View My Account"
          >
            <div className="h-9 w-9 rounded-full bg-blue-500/20 text-blue-300 flex items-center justify-center text-xs font-bold shrink-0">
              {initials(user.fullName)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-[10px] text-slate-400 truncate">
                {user.roles.map(formatRoleLabel).join(", ")}
              </p>
              <p className="text-[9px] text-emerald-400 uppercase tracking-wider mt-0.5">
                My Account · {user.dataScope || "SELF"}
              </p>
            </div>
          </Link>
          <button
            onClick={logout}
            className="mt-2 w-full flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/90 backdrop-blur border-b border-slate-200/80 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-semibold text-slate-800">{user.company?.name || "NexusHRMS"}</span>
              <span>·</span>
              <span>{user.departmentName || "Corporate"}</span>
              {user.employeeCode && (
                <>
                  <span>·</span>
                  <span className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded">
                    {user.employeeCode}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Badge variant="info" className="hidden md:inline-flex">
              {formatRoleLabel(user.roles[0] || "EMPLOYEE")}
            </Badge>
            <Badge variant="muted" className="hidden lg:inline-flex">
              Scope: {user.dataScope || "SELF"}
            </Badge>

            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
                )}
              </button>

              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border bg-white shadow-xl z-50 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b">
                      <p className="text-sm font-semibold text-slate-900">
                        Notifications {unreadCount > 0 && `(${unreadCount})`}
                      </p>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                        >
                          <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y">
                      {notifications.length === 0 ? (
                        <p className="p-6 text-center text-xs text-slate-500">All caught up!</p>
                      ) : (
                        notifications.map((n) => (
                          <Link
                            key={n.id}
                            href={n.link || "/"}
                            onClick={() => setNotifOpen(false)}
                            className={cn(
                              "block px-4 py-3 hover:bg-slate-50 transition-colors",
                              !n.isRead && "bg-blue-50/40",
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {formatDateTime(n.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {routeAllowed ? (
            children
          ) : (
            <div className="max-w-lg mx-auto mt-20 rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
              <div className="mx-auto h-12 w-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
                <ShieldOff className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">Access Restricted (403)</h1>
              <p className="text-sm text-slate-600 mt-2">
                Your current role (<strong>{user.roles.map(formatRoleLabel).join(", ")}</strong>) does not have permission to access{" "}
                <strong>{activeRouteItem?.label}</strong>.
              </p>
              <p className="text-xs text-slate-500 mt-2">
                Contact your Super Admin if you require additional permissions.
              </p>
              <Link href="/" className="inline-block mt-5">
                <Button size="sm">Back to Dashboard</Button>
              </Link>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
