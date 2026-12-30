"use client";

import { useEffect, useState } from "react";
import { Download, Play, Printer, Settings2, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { formatINR } from "@/lib/utils";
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
  StatusBadge,
  TableWrap,
  Tabs,
} from "@/components/ui/primitives";

export default function PayrollPage() {
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const canViewRuns = hasPermission("payroll.runs.view");
  const canProcess = hasPermission("payroll.runs.process");
  const canApprove = hasPermission("payroll.runs.approve");
  const canViewStructures = hasPermission("payroll.structures.view");
  const canManageStatutory = hasPermission("payroll.statutory.manage");
  const canExportBank = hasPermission("payroll.bank.export");
  const isPayrollAdmin = canViewRuns || canViewStructures || canManageStatutory;
  const isFinanceOrAdmin = canManageStatutory || canExportBank;

  const [tab, setTab] = useState(isPayrollAdmin ? "runs" : "payslips");
  const [loading, setLoading] = useState(true);
  const [runs, setRuns] = useState<any[]>([]);
  const [payslips, setPayslips] = useState<any[]>([]);
  const [structures, setStructures] = useState<any[]>([]);
  const [statutory, setStatutory] = useState<any>(null);
  const [runModal, setRunModal] = useState(false);
  const [runForm, setRunForm] = useState({
    month: new Date().getMonth() + 1,
    year: new Date().getFullYear(),
    workingDays: 22,
  });
  const [viewSlip, setViewSlip] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const slips = await api.get("/payroll/payslips");
      setPayslips(slips);
      if (canViewRuns || canViewStructures || canManageStatutory) {
        const [r, st, cfg] = await Promise.all([
          canViewRuns ? api.get("/payroll/runs") : Promise.resolve([]),
          canViewStructures ? api.get("/payroll/structures") : Promise.resolve([]),
          canManageStatutory || canViewRuns ? api.get("/payroll/statutory-config") : Promise.resolve(null),
        ]);
        setRuns(r);
        setStructures(st);
        setStatutory(cfg);
      }
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const processPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/payroll/runs/process", runForm);
      toast(`Payroll processed for ${runForm.month}/${runForm.year} with attendance & LOP integration`);
      setRunModal(false);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const updateRunStatus = async (id: string, status: string) => {
    try {
      await api.patch(`/payroll/runs/${id}/status`, { status });
      toast(`Payroll run marked ${status}`);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const saveStatutory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.patch("/payroll/statutory-config", statutory);
      toast("Indian statutory payroll rules updated");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll & Indian Statutory Compliance"
        description="Configurable EPF, ESI, PT, TDS rules, attendance/LOP-linked monthly payroll runs, payslips & bank payout CSV"
        actions={
          canProcess && (
            <Button size="sm" onClick={() => setRunModal(true)}>
              <Play className="h-3.5 w-3.5" /> Process Monthly Payroll
            </Button>
          )
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          ...(isPayrollAdmin ? [{ id: "runs", label: "Payroll Runs", count: runs.length }] : []),
          { id: "payslips", label: "Payslips", count: payslips.length },
          ...(isPayrollAdmin ? [{ id: "structures", label: "Salary Structures", count: structures.length }] : []),
          ...(isPayrollAdmin ? [{ id: "statutory", label: "Statutory Rules (India)" }] : []),
        ]}
      />

      {tab === "runs" && isPayrollAdmin && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Period</th>
                  <th className="py-2.5 px-3">Employees</th>
                  <th className="py-2.5 px-3">Total Gross</th>
                  <th className="py-2.5 px-3">Deductions</th>
                  <th className="py-2.5 px-3">Net Payout</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {runs.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-semibold">{String(r.month).padStart(2, "0")}/{r.year}</td>
                    <td className="py-3 px-3">{r.employeeCount}</td>
                    <td className="py-3 px-3">{formatINR(r.totalGross)}</td>
                    <td className="py-3 px-3 text-rose-600">{formatINR(r.totalDeductions)}</td>
                    <td className="py-3 px-3 font-bold text-emerald-700">{formatINR(r.totalNetPay)}</td>
                    <td className="py-3 px-3"><StatusBadge status={r.status} /></td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {canApprove && r.status === "CALCULATED" && (
                          <Button size="sm" variant="success" onClick={() => updateRunStatus(r.id, "APPROVED")}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                          </Button>
                        )}
                        {canApprove && r.status === "APPROVED" && (
                          <Button size="sm" onClick={() => updateRunStatus(r.id, "PAID")}>
                            Mark Paid
                          </Button>
                        )}
                        {canExportBank && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              api.download(`/payroll/runs/${r.id}/export-bank`, `bank-payout-${r.month}-${r.year}.csv`)
                            }
                          >
                            <Download className="h-3.5 w-3.5" /> Bank CSV
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "payslips" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Month</th>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Paid / LOP</th>
                  <th className="py-2.5 px-3">Gross</th>
                  <th className="py-2.5 px-3">EPF + PT + TDS</th>
                  <th className="py-2.5 px-3">Net Pay</th>
                  <th className="py-2.5 px-3 text-right">Slip</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {payslips.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-mono text-xs">{String(p.month).padStart(2, "0")}/{p.year}</td>
                    <td className="py-3 px-3 font-medium">
                      {p.employee.firstName} {p.employee.lastName}
                      <span className="block text-[11px] text-slate-500 font-normal">{p.employee.employeeCode}</span>
                    </td>
                    <td className="py-3 px-3 text-xs">{Number(p.paidDays)} / {Number(p.lopDays)} LOP</td>
                    <td className="py-3 px-3">{formatINR(p.grossEarnings)}</td>
                    <td className="py-3 px-3 text-rose-600">{formatINR(p.totalDeductions)}</td>
                    <td className="py-3 px-3 font-bold text-emerald-700">{formatINR(p.netPay)}</td>
                    <td className="py-3 px-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => setViewSlip(p)}>
                        View Payslip
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "structures" && isPayrollAdmin && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Annual CTC</th>
                  <th className="py-2.5 px-3">Monthly Gross</th>
                  <th className="py-2.5 px-3">Components</th>
                  <th className="py-2.5 px-3">Regime</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {structures.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-medium">
                      {s.employee.firstName} {s.employee.lastName}
                      <span className="block text-[11px] text-slate-500 font-normal">{s.employee.department?.name}</span>
                    </td>
                    <td className="py-3 px-3 font-semibold">{formatINR(s.annualCtc)}</td>
                    <td className="py-3 px-3">{formatINR(s.monthlyGross)}</td>
                    <td className="py-3 px-3 text-xs space-x-1">
                      {s.components?.map((c: any) => (
                        <Badge key={c.id} variant="muted">{c.code}: {formatINR(c.monthlyAmount)}</Badge>
                      ))}
                    </td>
                    <td className="py-3 px-3"><Badge variant="info">{s.taxRegime}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "statutory" && statutory && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-blue-600" /> Configurable Indian Statutory Rules (FY {statutory.financialYear})
            </CardTitle>
            <CardDescription>
              Update EPF, ESI, Professional Tax, TDS & Overtime rules without code changes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveStatutory} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <Label>EPF Employee Rate (%)</Label>
                <Input type="number" step="0.1" disabled={!isFinanceOrAdmin} value={statutory.epfEmployeeRate} onChange={(e) => setStatutory({ ...statutory, epfEmployeeRate: e.target.value })} />
              </div>
              <div>
                <Label>EPF Employer Rate (%)</Label>
                <Input type="number" step="0.1" disabled={!isFinanceOrAdmin} value={statutory.epfEmployerRate} onChange={(e) => setStatutory({ ...statutory, epfEmployerRate: e.target.value })} />
              </div>
              <div>
                <Label>EPF Wage Ceiling (INR)</Label>
                <Input type="number" disabled={!isFinanceOrAdmin} value={statutory.epfWageCeiling} onChange={(e) => setStatutory({ ...statutory, epfWageCeiling: e.target.value })} />
              </div>
              <div>
                <Label>ESI Employee Rate (%)</Label>
                <Input type="number" step="0.05" disabled={!isFinanceOrAdmin} value={statutory.esiEmployeeRate} onChange={(e) => setStatutory({ ...statutory, esiEmployeeRate: e.target.value })} />
              </div>
              <div>
                <Label>ESI Gross Ceiling (INR)</Label>
                <Input type="number" disabled={!isFinanceOrAdmin} value={statutory.esiGrossCeiling} onChange={(e) => setStatutory({ ...statutory, esiGrossCeiling: e.target.value })} />
              </div>
              <div>
                <Label>Professional Tax (Monthly INR)</Label>
                <Input type="number" disabled={!isFinanceOrAdmin} value={statutory.ptMonthlyAmount} onChange={(e) => setStatutory({ ...statutory, ptMonthlyAmount: e.target.value })} />
              </div>
              <div>
                <Label>TDS Standard Deduction (INR)</Label>
                <Input type="number" disabled={!isFinanceOrAdmin} value={statutory.tdsStandardDeduction} onChange={(e) => setStatutory({ ...statutory, tdsStandardDeduction: e.target.value })} />
              </div>
              <div>
                <Label>Overtime Multiplier</Label>
                <Input type="number" step="0.1" disabled={!isFinanceOrAdmin} value={statutory.overtimeMultiplier} onChange={(e) => setStatutory({ ...statutory, overtimeMultiplier: e.target.value })} />
              </div>
              {isFinanceOrAdmin && (
                <div className="sm:col-span-2 lg:col-span-3 flex justify-end pt-2">
                  <Button type="submit">Save Statutory Configuration</Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      <Modal open={runModal} onClose={() => setRunModal(false)} title="Process Monthly Payroll">
        <form onSubmit={processPayroll} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Month (1-12)</Label><Input type="number" min={1} max={12} value={runForm.month} onChange={(e) => setRunForm({ ...runForm, month: Number(e.target.value) })} /></div>
            <div><Label>Year</Label><Input type="number" value={runForm.year} onChange={(e) => setRunForm({ ...runForm, year: Number(e.target.value) })} /></div>
            <div><Label>Working Days</Label><Input type="number" value={runForm.workingDays} onChange={(e) => setRunForm({ ...runForm, workingDays: Number(e.target.value) })} /></div>
          </div>
          <p className="text-xs text-slate-500">
            Automatically integrates approved unpaid leaves (LOP), attendance overtime, EPF, ESI, PT, and TDS slab deductions for all active employees.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRunModal(false)}>Cancel</Button>
            <Button type="submit">Run Calculation</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(viewSlip)} onClose={() => setViewSlip(null)} title={viewSlip ? `Payslip — ${String(viewSlip.month).padStart(2, "0")}/${viewSlip.year}` : ""}>
        {viewSlip && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg bg-slate-50 border p-3 flex justify-between items-center">
              <div>
                <p className="font-bold text-slate-900">{viewSlip.employee.firstName} {viewSlip.employee.lastName}</p>
                <p className="text-xs text-slate-500">{viewSlip.employee.employeeCode} · {viewSlip.employee.designation?.title}</p>
              </div>
              <p className="text-xs text-slate-600">Paid Days: <strong>{Number(viewSlip.paidDays)}</strong> / {viewSlip.workingDays}</p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Earnings</p>
                <div className="space-y-1.5 text-xs">
                  {(viewSlip.earningsJson || []).map((e: any, i: number) => (
                    <div key={i} className="flex justify-between"><span>{e.label}</span><span className="font-medium">{formatINR(e.amount)}</span></div>
                  ))}
                  <div className="flex justify-between border-t pt-1.5 font-bold"><span>Total Gross</span><span>{formatINR(viewSlip.grossEarnings)}</span></div>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Deductions</p>
                <div className="space-y-1.5 text-xs">
                  {(viewSlip.deductionsJson || []).map((d: any, i: number) => (
                    <div key={i} className="flex justify-between"><span>{d.label}</span><span className="font-medium text-rose-600">{formatINR(d.amount)}</span></div>
                  ))}
                  <div className="flex justify-between border-t pt-1.5 font-bold"><span>Total Deductions</span><span className="text-rose-600">{formatINR(viewSlip.totalDeductions)}</span></div>
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between">
              <span className="font-semibold text-emerald-900">Net Take-Home Pay</span>
              <span className="text-xl font-bold text-emerald-700">{formatINR(viewSlip.netPay)}</span>
            </div>
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Print / Save PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
