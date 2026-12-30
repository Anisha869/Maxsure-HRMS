"use client";

import { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
} from "recharts";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  LoadingSpinner,
  PageHeader,
  TableWrap,
  Tabs,
} from "@/components/ui/primitives";

const REPORTS = [
  { id: "workforce", label: "Workforce" },
  { id: "recruitment", label: "Recruitment" },
  { id: "attendance", label: "Attendance" },
  { id: "leave", label: "Leave" },
  { id: "payroll", label: "Payroll" },
  { id: "performance", label: "Performance" },
  { id: "training", label: "Training" },
  { id: "turnover", label: "Turnover / Exits" },
];

export default function AnalyticsPage() {
  const { toast } = useToast();
  const [reportType, setReportType] = useState("workforce");
  const [dashboard, setDashboard] = useState<any>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/analytics/dashboard").then(setDashboard).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/analytics/reports/${reportType}`)
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch((e) => toast(e.message, "error"))
      .finally(() => setLoading(false));
  }, [reportType]);

  const cols = rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR Analytics & Reports"
        description="Live database analytics with Excel (.xlsx), CSV, and printable PDF report exports"
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => api.download(`/analytics/reports/${reportType}/export?format=csv`, `nexushrms-${reportType}.csv`)}
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button
              size="sm"
              onClick={() => api.download(`/analytics/reports/${reportType}/export?format=xlsx`, `nexushrms-${reportType}.xlsx`)}
            >
              <Download className="h-3.5 w-3.5" /> Export Excel
            </Button>
            <Button size="sm" variant="secondary" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" /> Print PDF
            </Button>
          </>
        }
      />

      {dashboard && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader>
              <CardTitle>Headcount by Department</CardTitle>
              <CardDescription>Live active employee count</CardDescription>
            </CardHeader>
            <CardContent className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dashboard.charts.departmentWorkforce}>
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
              <CardTitle>Payroll Trend (Gross vs Net)</CardTitle>
              <CardDescription>INR payout across recent payroll runs</CardDescription>
            </CardHeader>
            <CardContent className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dashboard.charts.payrollTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="gross" stroke="#2563eb" strokeWidth={2} />
                  <Line type="monotone" dataKey="netPay" stroke="#10b981" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}

      <Tabs active={reportType} onChange={setReportType} tabs={REPORTS} />

      <Card>
        <CardContent className="pt-5">
          {loading ? (
            <LoadingSpinner />
          ) : rows.length === 0 ? (
            <p className="text-center text-xs text-slate-500 py-8">No records found for this report.</p>
          ) : (
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  {cols.map((c) => (
                    <th key={c} className="py-2.5 px-3">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50 text-xs">
                    {cols.map((c) => (
                      <td key={c} className="py-2.5 px-3 whitespace-nowrap">{String(r[c] ?? "—")}</td>
                    ))}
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
