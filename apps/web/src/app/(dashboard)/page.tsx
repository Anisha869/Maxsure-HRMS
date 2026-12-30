"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Users,
  CalendarCheck2,
  Briefcase,
  ClipboardCheck,
  UserPlus,
  Wallet,
  Clock,
  Award,
  Megaphone,
  FileWarning,
  Laptop,
  LogOut,
  ArrowUpRight,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { captureCurrentLocation } from "@/lib/geo";
import { useToast } from "@/components/ui/toast";
import { ROLE_LABELS } from "@/types";
import { formatDate, formatDateTime, formatINR, humanize } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LoadingSpinner,
  PageHeader,
  StatCard,
  StatusBadge,
} from "@/components/ui/primitives";

const CHART_COLORS = ["#2563eb", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#06b6d4"];

export default function DashboardPage() {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [clockLoading, setClockLoading] = useState(false);

  const load = async () => {
    try {
      const res = await api.get("/analytics/dashboard");
      setData(res);
    } catch (err: any) {
      toast(err.message || "Failed to load dashboard", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleClock = async (action: "in" | "out", mode = "OFFICE") => {
    setClockLoading(true);
    try {
      toast("Capturing GPS location...", "info");
      const geo = await captureCurrentLocation();
      await api.post(action === "in" ? "/attendance/check-in" : "/attendance/check-out", {
        workMode: mode,
        ...geo,
      });
      toast(
        action === "in"
          ? `Checked in! (${geo.locationLabel})`
          : `Checked out! (${geo.locationLabel})`,
      );
      load();
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setClockLoading(false);
    }
  };

  if (loading || !data) return <LoadingSpinner label="Loading live HR dashboard..." />;

  const k = data.kpis;
  const isAdminOrHr = hasRole("SUPER_ADMIN", "HR_ADMIN");
  const isIt = hasRole("IT_TEAM");
  const isFinance = hasRole("FINANCE_TEAM");
  const isEmployeeOnly =
    user?.roles.length === 1 && user.roles[0] === "EMPLOYEE";
  const todayAtt = data.selfService?.todayAttendance;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${user?.fullName?.split(" ")[0]}`}
        description={`${ROLE_LABELS[user?.roles[0] || "EMPLOYEE"]} Workspace · Live database metrics from ${user?.company?.name || "your organization"}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!todayAtt?.checkIn ? (
              <>
                <Button size="sm" onClick={() => handleClock("in", "OFFICE")} disabled={clockLoading}>
                  <Clock className="h-3.5 w-3.5" /> Clock In (Office)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleClock("in", "REMOTE")}
                  disabled={clockLoading}
                >
                  Clock In (WFH)
                </Button>
              </>
            ) : !todayAtt?.checkOut ? (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => handleClock("out")}
                disabled={clockLoading}
              >
                <Clock className="h-3.5 w-3.5" /> Clock Out
              </Button>
            ) : (
              <Badge variant="success">
                Logged {Number(todayAtt.workHours).toFixed(1)} hrs today
              </Badge>
            )}
            <Link href="/assistant">
              <Button size="sm" variant="secondary">
                Ask AI Assistant
              </Button>
            </Link>
          </div>
        }
      />

      {/* Role-aware KPI Grid */}
      {isEmployeeOnly ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Today Status"
            value={todayAtt ? humanize(todayAtt.status) : "Not Clocked In"}
            hint={todayAtt?.checkIn ? `In: ${formatDateTime(todayAtt.checkIn)}` : "Clock in to track hours"}
            icon={<Clock className="h-5 w-5" />}
            tone="blue"
          />
          <StatCard
            label="Available Leave"
            value={data.selfService.leaveBalances.reduce(
              (s: number, b: any) =>
                s + Math.max(0, Number(b.allocated) + Number(b.carriedOver) - Number(b.used) - Number(b.pending)),
              0,
            )}
            hint="Paid leave days remaining"
            icon={<CalendarCheck2 className="h-5 w-5" />}
            tone="emerald"
          />
          <StatCard
            label="Pending Trainings"
            value={data.selfService.pendingTrainings}
            hint="Assigned induction & L&D"
            icon={<ClipboardCheck className="h-5 w-5" />}
            tone="amber"
          />
          <StatCard
            label="Open Internal Roles"
            value={k.openRequisitions}
            hint="Explore internal mobility"
            icon={<Briefcase className="h-5 w-5" />}
            tone="violet"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Active Employees"
            value={k.activeEmployees}
            hint={`${k.totalEmployees} total · ${k.probationCount} on probation`}
            icon={<Users className="h-5 w-5" />}
            tone="blue"
          />
          <StatCard
            label="Today Attendance"
            value={`${k.attendanceRate}%`}
            hint={`${k.presentToday} present · ${k.lateToday} late · ${k.anomalyToday} anomalies`}
            icon={<CalendarCheck2 className="h-5 w-5" />}
            tone="emerald"
          />
          {isIt && !isAdminOrHr ? (
            <StatCard
              label="Pending Asset Requests"
              value={k.pendingAssetRequests}
              hint="New hire & IT provisioning"
              icon={<Laptop className="h-5 w-5" />}
              tone="amber"
            />
          ) : isFinance && !isAdminOrHr ? (
            <StatCard
              label="Latest Payroll Net"
              value={formatINR(k.latestPayrollNet)}
              hint="Last processed payout"
              icon={<Wallet className="h-5 w-5" />}
              tone="violet"
            />
          ) : (
            <StatCard
              label="Open Positions"
              value={k.openRequisitions}
              hint={`${k.newJoiners} new joiner(s) this month`}
              icon={<Briefcase className="h-5 w-5" />}
              tone="violet"
            />
          )}
          <StatCard
            label="Pending Approvals"
            value={k.pendingApprovals}
            hint={`${k.pendingLeaves} leave · ${k.pendingRequisitions} hiring · ${k.pendingCorrections} att.`}
            icon={<ClipboardCheck className="h-5 w-5" />}
            tone="amber"
          />
        </div>
      )}

      {/* Secondary Quick Lifecycle Strip */}
      {!isEmployeeOnly && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Link href="/onboarding">
            <Card className="p-3.5 hover:border-blue-300 transition-colors flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <UserPlus className="h-4 w-4 text-blue-600" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">New Joiners</p>
                  <p className="text-[11px] text-slate-500">{k.newJoiners} this month</p>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 text-slate-400" />
            </Card>
          </Link>
          <Link href="/payroll">
            <Card className="p-3.5 hover:border-emerald-300 transition-colors flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Wallet className="h-4 w-4 text-emerald-600" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">Latest Net Payroll</p>
                  <p className="text-[11px] text-slate-500">{formatINR(k.latestPayrollNet)}</p>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 text-slate-400" />
            </Card>
          </Link>
          <Link href="/learning">
            <Card className="p-3.5 hover:border-violet-300 transition-colors flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Award className="h-4 w-4 text-violet-600" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">Training Rate</p>
                  <p className="text-[11px] text-slate-500">{k.trainingCompletionRate}% completed</p>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 text-slate-400" />
            </Card>
          </Link>
          <Link href="/exit">
            <Card className="p-3.5 hover:border-rose-300 transition-colors flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <LogOut className="h-4 w-4 text-rose-600" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">Active Exits</p>
                  <p className="text-[11px] text-slate-500">{k.activeExits} in notice/clearance</p>
                </div>
              </div>
              <ArrowUpRight className="h-4 w-4 text-slate-400" />
            </Card>
          </Link>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Department-wise Workforce</CardTitle>
            <CardDescription>Live active employee distribution across departments</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.departmentWorkforce}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="employees" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recruitment Pipeline</CardTitle>
            <CardDescription>Applications by current lifecycle stage</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {data.charts.recruitmentPipeline.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No active applications yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.charts.recruitmentPipeline}
                    dataKey="count"
                    nameKey="stage"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {data.charts.recruitmentPipeline.map((_: any, i: number) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: any, name: any) => [val, humanize(String(name))]} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Operational Widgets */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Upcoming Interviews */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Upcoming Interviews</CardTitle>
              <CardDescription>Next scheduled candidate rounds</CardDescription>
            </div>
            <Link href="/recruitment" className="text-xs text-blue-600 hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.upcomingInterviews.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No upcoming interviews scheduled.</p>
            ) : (
              data.upcomingInterviews.map((iv: any) => (
                <div key={iv.id} className="rounded-lg border p-3 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {iv.application.candidate.fullName}
                    </p>
                    <p className="text-xs text-slate-500">{iv.application.requisition.title}</p>
                    <p className="text-[11px] text-blue-600 mt-1">
                      {formatDateTime(iv.scheduledAt)} · {iv.interviewer.fullName}
                    </p>
                  </div>
                  <StatusBadge status={iv.round} />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Announcements & Kudos */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <Megaphone className="h-4 w-4 text-blue-600" /> Announcements & Kudos
              </CardTitle>
              <CardDescription>Latest company highlights</CardDescription>
            </div>
            <Link href="/engagement" className="text-xs text-blue-600 hover:underline">
              Open
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.announcements.slice(0, 2).map((a: any) => (
              <div key={a.id} className="rounded-lg bg-blue-50/50 border border-blue-100 p-3">
                <p className="text-xs font-semibold text-slate-900">{a.title}</p>
                <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{a.content}</p>
              </div>
            ))}
            {data.recognitions.slice(0, 2).map((r: any) => (
              <div key={r.id} className="rounded-lg bg-amber-50/60 border border-amber-100 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-900">
                    🏆 {r.recipient.firstName} {r.recipient.lastName}
                  </p>
                  <Badge variant="warning">+{r.points} pts</Badge>
                </div>
                <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{r.message}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Document Expiry & Recent HR Activity */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <FileWarning className="h-4 w-4 text-amber-600" /> Compliance & Activity
            </CardTitle>
            <CardDescription>Expiring docs & recent system audit</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.expiringDocs.map((d: any) => (
              <div key={d.id} className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs">
                <p className="font-semibold text-amber-900">{d.title}</p>
                <p className="text-amber-700">Expires {formatDate(d.expiryDate)}</p>
              </div>
            ))}
            {data.recentAudit.slice(0, 5).map((log: any) => (
              <div key={log.id} className="flex items-center justify-between gap-2 text-xs py-1.5 border-b last:border-0">
                <div className="min-w-0">
                  <p className="font-medium text-slate-800 truncate">
                    {humanize(log.action)} · {log.entity}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">{log.userEmail || "system"}</p>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">
                  {formatDateTime(log.createdAt)}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
