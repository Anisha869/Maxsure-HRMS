"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, MapPin, CalendarDays } from "lucide-react";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatDateTime } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LoadingSpinner,
  StatusBadge,
  TableWrap,
} from "@/components/ui/primitives";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAYS_FULL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

/**
 * Full 12-month annual attendance calendar for employees (and HR inspecting a single employee).
 * Green = Present, Red = Absent, Blue = Leave, Amber = Holiday, Gray = Weekend.
 */
export function YearlyAttendanceCalendar({
  employeeId,
}: {
  employeeId?: string;
}) {
  const { toast } = useToast();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const qs = employeeId ? `?year=${year}&employeeId=${encodeURIComponent(employeeId)}` : `?year=${year}`;
    api
      .get(`/attendance/calendar/year${qs}`)
      .then((res) => {
        setData(res);
        setSelectedDate(null);
      })
      .catch((err) => toast(err.message || "Failed to load yearly calendar", "error"))
      .finally(() => setLoading(false));
  }, [year, employeeId]);

  const selectedDayInfo = selectedDate && data?.days ? data.days[selectedDate] : null;

  return (
    <div className="space-y-5">
      {/* Year Picker + Summary */}
      <Card className="p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button size="sm" variant="outline" onClick={() => setYear((y) => y - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="text-center min-w-[96px]">
              <p className="text-lg font-bold text-slate-900">{year}</p>
              <p className="text-[11px] text-slate-500">Annual Attendance</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setYear((y) => y + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            {year !== currentYear && (
              <Button size="sm" variant="ghost" onClick={() => setYear(currentYear)}>
                This Year
              </Button>
            )}
          </div>

          {data?.summary && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 font-semibold">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Present: {data.summary.present}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 px-3 py-1 font-semibold">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Absent: {data.summary.absent}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 font-semibold">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-400" />
                Leave: {data.summary.leave}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1 font-semibold">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                Holiday: {data.summary.holiday}
              </span>
              <Badge variant="info">{data.summary.attendancePct}% Rate</Badge>
            </div>
          )}
        </div>
      </Card>

      {/* Selected Day Details */}
      {selectedDate && selectedDayInfo && (
        <Card className="p-4 border-blue-200 bg-blue-50/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-blue-600" />
              <span className="font-bold text-slate-900 text-sm">{formatDate(selectedDate)}</span>
              <StatusBadge status={selectedDayInfo.rawStatus || selectedDayInfo.status} />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-slate-600">
              {selectedDayInfo.checkIn && <span>In: <strong>{formatDateTime(selectedDayInfo.checkIn)}</strong></span>}
              {selectedDayInfo.checkOut && <span>Out: <strong>{formatDateTime(selectedDayInfo.checkOut)}</strong></span>}
              {selectedDayInfo.workHours > 0 && <span>Hours: <strong>{selectedDayInfo.workHours.toFixed(1)}h</strong></span>}
              {selectedDayInfo.note && <span className="text-slate-700 font-medium">{selectedDayInfo.note}</span>}
              {selectedDayInfo.checkInLat && selectedDayInfo.checkInLng && (
                <a
                  href={`https://www.google.com/maps?q=${selectedDayInfo.checkInLat},${selectedDayInfo.checkInLng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                >
                  <MapPin className="h-3.5 w-3.5" /> GPS Map
                </a>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* 12-Month Grid */}
      {loading ? (
        <LoadingSpinner label={`Loading ${year} attendance calendar...`} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {MONTH_NAMES.map((mName, mIdx) => {
            const firstDay = new Date(Date.UTC(year, mIdx, 1)).getUTCDay();
            const daysInMonth = new Date(Date.UTC(year, mIdx + 1, 0)).getUTCDate();
            const cells: Array<number | null> = [
              ...Array(firstDay).fill(null),
              ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
            ];
            return (
              <Card key={mName} className="p-4">
                <p className="text-sm font-bold text-slate-900 mb-2.5">{mName} {year}</p>
                <div className="grid grid-cols-7 gap-1 text-center mb-1">
                  {WEEKDAYS.map((wd, idx) => (
                    <span key={idx} className="text-[10px] font-semibold text-slate-400">
                      {wd}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {cells.map((day, idx) => {
                    if (!day) return <div key={`e-${idx}`} className="h-7" />;
                    const key = `${year}-${pad2(mIdx + 1)}-${pad2(day)}`;
                    const info = data?.days?.[key];
                    const st = info?.status || "FUTURE";

                    let cls = "bg-white text-slate-400 border border-slate-100 hover:border-slate-300";
                    if (st === "PRESENT") cls = "bg-emerald-500 text-white font-semibold hover:bg-emerald-600 shadow-sm";
                    else if (st === "ABSENT") cls = "bg-rose-500 text-white font-semibold hover:bg-rose-600 shadow-sm";
                    else if (st === "ON_LEAVE") cls = "bg-blue-100 text-blue-800 font-medium border border-blue-200 hover:bg-blue-200";
                    else if (st === "HOLIDAY") cls = "bg-amber-100 text-amber-800 font-medium border border-amber-200 hover:bg-amber-200";
                    else if (st === "WEEK_OFF") cls = "bg-slate-100 text-slate-400";
                    else if (st === "BEFORE_JOIN") cls = "bg-slate-50 text-slate-300";

                    const isSelected = selectedDate === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedDate(key)}
                        title={`${key} — ${st}${info?.note ? `: ${info.note}` : ""}`}
                        className={`h-7 rounded-md text-[11px] flex items-center justify-center transition-all ${cls} ${
                          isSelected ? "ring-2 ring-offset-1 ring-blue-600" : ""
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Super Admin & HR Admin company-wide attendance calendar.
 * Shows live Present/Absent/Leave counts on every date cell; clicking any date
 * reveals ALL employees' attendance records (including absentees & GPS map links).
 */
export function AdminAttendanceCalendar() {
  const { toast } = useToast();
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;

  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [calData, setCalData] = useState<any>(null);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [dayData, setDayData] = useState<any>(null);
  const [loadingCal, setLoadingCal] = useState(true);
  const [loadingDay, setLoadingDay] = useState(false);

  useEffect(() => {
    setLoadingCal(true);
    api
      .get(`/attendance/calendar/admin?month=${month}&year=${year}`)
      .then(setCalData)
      .catch((err) => toast(err.message || "Failed to load admin calendar", "error"))
      .finally(() => setLoadingCal(false));
  }, [month, year]);

  useEffect(() => {
    if (!selectedDate) return;
    setLoadingDay(true);
    api
      .get(`/attendance/calendar/day?date=${selectedDate}`)
      .then(setDayData)
      .catch((err) => toast(err.message || "Failed to load date attendance", "error"))
      .finally(() => setLoadingDay(false));
  }, [selectedDate]);

  const prevMonth = () => {
    if (month === 1) {
      setMonth(12);
      setYear((y) => y - 1);
    } else setMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (month === 12) {
      setMonth(1);
      setYear((y) => y + 1);
    } else setMonth((m) => m + 1);
  };

  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<number | null> = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div className="space-y-5">
      {/* Month Calendar */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-blue-600" />
                Company Attendance Calendar — {MONTH_NAMES[month - 1]} {year}
              </CardTitle>
              <CardDescription>
                Super Admin &amp; HR Admin view · Click any date to inspect all employees&apos; attendance &amp; GPS locations
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={prevMonth}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setMonth(now.getMonth() + 1);
                  setYear(now.getFullYear());
                  setSelectedDate(todayKey);
                }}
              >
                Today
              </Button>
              <Button size="sm" variant="outline" onClick={nextMonth}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loadingCal ? (
            <LoadingSpinner label="Loading monthly calendar..." />
          ) : (
            <>
              <div className="grid grid-cols-7 gap-2 text-center mb-2">
                {WEEKDAYS_FULL.map((w) => (
                  <span key={w} className="text-xs font-semibold uppercase text-slate-400">
                    {w}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-2">
                {cells.map((day, idx) => {
                  if (!day) return <div key={`empty-${idx}`} className="min-h-[76px]" />;
                  const key = `${year}-${pad2(month)}-${pad2(day)}`;
                  const info = calData?.days?.[key];
                  const isSelected = selectedDate === key;
                  const isToday = key === todayKey;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedDate(key)}
                      className={`min-h-[76px] rounded-xl border p-2 text-left flex flex-col justify-between transition-all ${
                        isSelected
                          ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/30"
                          : info?.isWeekend
                            ? "bg-slate-50 border-slate-200/70 hover:border-slate-300"
                            : "bg-white border-slate-200 hover:border-blue-300 hover:shadow-sm"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`text-xs font-bold ${
                            isToday
                              ? "h-5 w-5 rounded-full bg-blue-600 text-white flex items-center justify-center"
                              : info?.isWeekend
                                ? "text-slate-400"
                                : "text-slate-800"
                          }`}
                        >
                          {day}
                        </span>
                        {info?.holiday && (
                          <span className="text-[9px] font-semibold text-amber-700 bg-amber-100 rounded px-1 truncate max-w-[60px]">
                            Holiday
                          </span>
                        )}
                      </div>

                      {info && !info.isWeekend && !info.holiday && !info.isFuture && info.total > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          <span className="text-[10px] font-semibold rounded bg-emerald-100 text-emerald-800 px-1.5 py-0.5">
                            {info.present}P
                          </span>
                          <span className="text-[10px] font-semibold rounded bg-rose-100 text-rose-800 px-1.5 py-0.5">
                            {info.absent}A
                          </span>
                          {info.leave > 0 && (
                            <span className="text-[10px] font-semibold rounded bg-blue-100 text-blue-800 px-1.5 py-0.5">
                              {info.leave}L
                            </span>
                          )}
                        </div>
                      )}
                      {info?.isWeekend && (
                        <span className="text-[10px] text-slate-400">Week Off</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Selected Date — All Employees Breakdown */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle>All Employees Attendance — {formatDate(selectedDate)}</CardTitle>
              <CardDescription>
                Complete company roster showing present, absent, leave &amp; GPS check-in locations
              </CardDescription>
            </div>
            {dayData?.summary && (
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="success">Present: {dayData.summary.present}</Badge>
                <Badge variant="danger">Absent: {dayData.summary.absent}</Badge>
                <Badge variant="info">On Leave: {dayData.summary.onLeave}</Badge>
                <Badge variant="muted">Total: {dayData.summary.total}</Badge>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {loadingDay ? (
            <LoadingSpinner label="Loading all employees for selected date..." />
          ) : !dayData?.rows?.length ? (
            <p className="text-xs text-slate-500 text-center py-8">No active employees found.</p>
          ) : (
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Check In / Out</th>
                  <th className="py-2.5 px-3">Hours</th>
                  <th className="py-2.5 px-3">GPS Location</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {dayData.rows.map((row: any) => (
                  <tr key={row.employeeId} className="hover:bg-slate-50">
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{row.name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">{row.employeeCode}</p>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">{row.department}</td>
                    <td className="py-3 px-3">
                      <StatusBadge status={row.status} />
                      {row.note && <p className="text-[10px] text-slate-500 mt-0.5">{row.note}</p>}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {row.checkIn ? formatDateTime(row.checkIn) : "—"}
                      {row.checkOut ? ` → ${formatDateTime(row.checkOut)}` : ""}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      {row.workHours > 0 ? `${row.workHours.toFixed(1)}h` : "—"}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      {row.checkInLat && row.checkInLng ? (
                        <a
                          href={`https://www.google.com/maps?q=${row.checkInLat},${row.checkInLng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {row.checkInLat.toFixed(4)}, {row.checkInLng.toFixed(4)}
                        </a>
                      ) : (
                        <span className="text-slate-400">{row.checkInLocation || "—"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
