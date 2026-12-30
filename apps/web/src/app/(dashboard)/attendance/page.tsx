"use client";

import { useEffect, useState } from "react";
import { Clock, Plus, CheckCircle2, XCircle, AlertTriangle, CalendarDays, MapPin } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { captureCurrentLocation } from "@/lib/geo";
import { formatDate, formatDateTime } from "@/lib/utils";
import {
  AdminAttendanceCalendar,
  YearlyAttendanceCalendar,
} from "@/components/attendance/attendance-calendars";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  LoadingSpinner,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  TableWrap,
  Tabs,
  Textarea,
} from "@/components/ui/primitives";

export default function AttendancePage() {
  const { hasRole } = useAuth();
  const { toast } = useToast();
  const isSuperOrHr = hasRole("SUPER_ADMIN", "HR_ADMIN");
  const canApprove = hasRole("SUPER_ADMIN", "HR_ADMIN", "DEPARTMENT_MANAGER");

  const [tab, setTab] = useState(isSuperOrHr ? "admin_calendar" : "year_calendar");
  const [loading, setLoading] = useState(true);
  const [today, setToday] = useState<any>(null);
  const [records, setRecords] = useState<any[]>([]);
  const [corrections, setCorrections] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [modal, setModal] = useState<"leave" | "correction" | null>(null);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      const [td, att, cor, sh, hol, lts, bal, apps] = await Promise.all([
        api.get("/attendance/today"),
        api.get("/attendance"),
        api.get("/attendance/corrections"),
        api.get("/attendance/shifts"),
        api.get("/attendance/holidays"),
        api.get("/leave/types"),
        api.get("/leave/balances"),
        api.get("/leave/applications"),
      ]);
      setToday(td);
      setRecords(att);
      setCorrections(cor);
      setShifts(sh);
      setHolidays(hol);
      setLeaveTypes(lts);
      setBalances(bal);
      setApplications(apps);
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const clock = async (type: "in" | "out", mode = "OFFICE") => {
    try {
      toast("Capturing GPS location...", "info");
      const geo = await captureCurrentLocation();
      await api.post(type === "in" ? "/attendance/check-in" : "/attendance/check-out", {
        workMode: mode,
        ...geo,
      });
      toast(
        type === "in"
          ? `Checked in! Location: ${geo.locationLabel}`
          : `Checked out! Location: ${geo.locationLabel}`,
      );
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const reviewLeave = async (id: string, action: "APPROVE" | "REJECT") => {
    try {
      await api.patch(`/leave/applications/${id}/review`, { action });
      toast(action === "APPROVE" ? "Leave approved (feeds payroll if LOP)" : "Leave rejected");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const reviewCorrection = async (id: string, status: string) => {
    try {
      await api.patch(`/attendance/corrections/${id}/review`, { status });
      toast(`Correction ${status.toLowerCase()}`);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (modal === "leave") {
        await api.post("/leave/applications", form);
        toast("Leave application submitted");
      } else if (modal === "correction") {
        await api.post("/attendance/corrections", form);
        toast("Attendance correction requested");
      }
      setModal(null);
      setForm({});
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance & Leave Management"
        description="Real-time check-in/out, anomalies, shifts, holidays, multi-level leave approvals & payroll LOP integration"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => { setForm({}); setModal("correction"); }}>
              Request Correction
            </Button>
            <Button size="sm" onClick={() => { setForm({ leaveTypeId: leaveTypes[0]?.id }); setModal("leave"); }}>
              <Plus className="h-3.5 w-3.5" /> Apply Leave
            </Button>
          </>
        }
      />

      {/* Clock-in Banner */}
      <Card className="p-5 bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-blue-100">Today&apos;s Attendance</p>
            <p className="text-xl font-bold mt-1">
              {today?.checkIn
                ? `Checked in at ${formatDateTime(today.checkIn)}${today.checkOut ? ` · Out ${formatDateTime(today.checkOut)}` : ""}`
                : "You haven't checked in today"}
            </p>
            {today && (
              <p className="text-xs text-blue-100 mt-1 flex flex-wrap items-center gap-2">
                <span>Mode: {today.workMode} · Late: {today.lateMinutes} mins · Work Hours: {Number(today.workHours).toFixed(2)}h</span>
                {today.checkInLocation && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px]">
                    <MapPin className="h-3 w-3" /> {today.checkInLocation}
                  </span>
                )}
              </p>
            )}
          </div>
          <div className="flex gap-2">
            {!today?.checkIn ? (
              <>
                <Button variant="secondary" onClick={() => clock("in", "OFFICE")}>
                  <Clock className="h-4 w-4" /> Check In (Office)
                </Button>
                <Button variant="outline" className="bg-white/10 text-white border-white/30 hover:bg-white/20" onClick={() => clock("in", "REMOTE")}>
                  WFH Check In
                </Button>
              </>
            ) : !today?.checkOut ? (
              <Button variant="destructive" onClick={() => clock("out")}>
                Check Out
              </Button>
            ) : (
              <Badge variant="success" className="text-sm px-3 py-1">Shift Complete</Badge>
            )}
          </div>
        </div>
      </Card>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          ...(isSuperOrHr ? [{ id: "admin_calendar", label: "All Employees Calendar" }] : []),
          { id: "year_calendar", label: "My Year Calendar" },
          { id: "attendance", label: "Attendance Log", count: records.length },
          { id: "leaves", label: "Leave Requests", count: applications.length },
          { id: "balances", label: "Leave Balances", count: balances.length },
          { id: "corrections", label: "Corrections", count: corrections.length },
          { id: "calendar", label: "Shifts & Holidays", count: holidays.length },
        ]}
      />

      {tab === "admin_calendar" && isSuperOrHr && <AdminAttendanceCalendar />}

      {tab === "year_calendar" && <YearlyAttendanceCalendar />}

      {tab === "attendance" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3">GPS Location</th>
                  <th className="py-2.5 px-3">Hours / OT</th>
                  <th className="py-2.5 px-3">Late</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Anomaly</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 text-xs">{formatDate(r.date)}</td>
                    <td className="py-3 px-3 font-medium">
                      {r.employee.firstName} {r.employee.lastName}
                      <span className="block text-[11px] text-slate-500 font-normal">{r.employee.department?.name}</span>
                    </td>
                    <td className="py-3 px-3 text-xs">{r.workMode}</td>
                    <td className="py-3 px-3 text-xs">
                      {r.checkInLat && r.checkInLng ? (
                        <a
                          href={`https://www.google.com/maps?q=${r.checkInLat},${r.checkInLng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {Number(r.checkInLat).toFixed(4)}, {Number(r.checkInLng).toFixed(4)}
                        </a>
                      ) : (
                        <span className="text-slate-400">{r.checkInLocation || "—"}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs">{Number(r.workHours).toFixed(1)}h / {Number(r.overtimeHours).toFixed(1)}h OT</td>
                    <td className="py-3 px-3 text-xs">{r.lateMinutes}m</td>
                    <td className="py-3 px-3"><StatusBadge status={r.status} /></td>
                    <td className="py-3 px-3">
                      {r.isAnomaly ? (
                        <Badge variant="danger">
                          <AlertTriangle className="h-3 w-3 mr-1" /> {r.anomalyReason || "Flagged"}
                        </Badge>
                      ) : (
                        <span className="text-xs text-slate-400">Normal</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "leaves" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Dates</th>
                  <th className="py-2.5 px-3">Days</th>
                  <th className="py-2.5 px-3">Reason</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {applications.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-medium">
                      {l.employee.firstName} {l.employee.lastName}
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant={l.leaveType.isPaid ? "info" : "warning"}>
                        {l.leaveType.code} {!l.leaveType.isPaid && "(LOP)"}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 text-xs">{formatDate(l.startDate)} – {formatDate(l.endDate)}</td>
                    <td className="py-3 px-3 font-medium">{Number(l.days)}</td>
                    <td className="py-3 px-3 text-xs text-slate-600 max-w-xs truncate">{l.reason}</td>
                    <td className="py-3 px-3"><StatusBadge status={l.status} /></td>
                    <td className="py-3 px-3 text-right">
                      {canApprove && ["PENDING", "MANAGER_APPROVED"].includes(l.status) && (
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" variant="success" onClick={() => reviewLeave(l.id, "APPROVE")}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => reviewLeave(l.id, "REJECT")}>
                            <XCircle className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "balances" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {balances.slice(0, 18).map((b) => {
            const avail = Number(b.allocated) + Number(b.carriedOver) - Number(b.used) - Number(b.pending);
            return (
              <Card key={b.id} className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{b.leaveType.name}</p>
                    <p className="text-xs text-slate-500">{b.employee.firstName} {b.employee.lastName}</p>
                  </div>
                  <Badge variant="info">{b.leaveType.code}</Badge>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3 text-center text-xs bg-slate-50 rounded-lg p-2">
                  <div><p className="text-slate-400">Quota</p><p className="font-bold">{Number(b.allocated)}</p></div>
                  <div><p className="text-slate-400">Used</p><p className="font-bold">{Number(b.used)}</p></div>
                  <div><p className="text-slate-400">Available</p><p className="font-bold text-emerald-700">{avail}</p></div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {tab === "corrections" && (
        <Card>
          <CardContent className="pt-5 space-y-3">
            {corrections.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No attendance correction requests.</p>
            ) : (
              corrections.map((c) => (
                <div key={c.id} className="rounded-lg border p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{c.employee.firstName} {c.employee.lastName} · {formatDate(c.date)}</p>
                    <p className="text-xs text-slate-600">{c.reason}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={c.status} />
                    {canApprove && c.status === "PENDING" && (
                      <>
                        <Button size="sm" variant="success" onClick={() => reviewCorrection(c.id, "APPROVED")}>Approve</Button>
                        <Button size="sm" variant="outline" onClick={() => reviewCorrection(c.id, "REJECTED")}>Reject</Button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {tab === "calendar" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Company Shifts</CardTitle>
              <CardDescription>Default working schedule & grace period</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {shifts.map((s) => (
                <div key={s.id} className="rounded-lg border p-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">{s.name}</p>
                    <p className="text-xs text-slate-500">{s.startTime} – {s.endTime} · Grace {s.graceMinutes}m · {Number(s.fullDayHours)}h full day</p>
                  </div>
                  {s.isDefault && <Badge variant="success">Default</Badge>}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-blue-600" /> Holiday Calendar</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {holidays.map((h) => (
                <div key={h.id} className="rounded-lg border p-3 flex items-center justify-between text-sm">
                  <span className="font-medium">{h.name}</span>
                  <span className="text-xs text-slate-500">{formatDate(h.date)}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === "leave" ? "Apply for Leave" : "Request Attendance Correction"}>
        <form onSubmit={submitForm} className="space-y-3.5">
          {modal === "leave" ? (
            <>
              <div>
                <Label>Leave Type</Label>
                <Select value={form.leaveTypeId || ""} onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })}>
                  {leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>{lt.name} ({lt.code})</option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Start Date</Label><Input type="date" required onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
                <div><Label>End Date</Label><Input type="date" required onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></div>
              </div>
              <div><Label>Reason</Label><Textarea required onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
            </>
          ) : (
            <>
              <div><Label>Date</Label><Input type="date" required onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
              <div><Label>Reason for Correction</Label><Textarea required onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit">Submit</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
