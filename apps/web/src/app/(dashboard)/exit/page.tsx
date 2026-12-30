"use client";

import { useEffect, useState } from "react";
import { Plus, CheckCircle2, FileCheck2, Calculator } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatINR } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  LoadingSpinner,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui/primitives";

export default function ExitPage() {
  const { hasRole } = useAuth();
  const { toast } = useToast();
  const canClear = hasRole("SUPER_ADMIN", "HR_ADMIN", "IT_TEAM", "FINANCE_TEAM", "DEPARTMENT_MANAGER");
  const canSettle = hasRole("SUPER_ADMIN", "HR_ADMIN", "FINANCE_TEAM");

  const [resignations, setResignations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<"resign" | "settlement" | null>(null);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      setResignations(await api.get("/exit/resignations"));
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submitResign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/exit/resignations", form);
      toast("Resignation submitted — employee marked On Notice");
      setModal(null);
      setForm({});
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const reviewResign = async (id: string, action: "APPROVE" | "REJECT") => {
    try {
      await api.patch(`/exit/resignations/${id}/review`, { action });
      toast(action === "APPROVE" ? "Approved — 4-department clearance initiated!" : "Resignation rejected");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const clearDept = async (clearanceId: string, status: string) => {
    try {
      await api.patch(`/exit/clearances/${clearanceId}`, { status, checklistNote: "Cleared via portal" });
      toast(`Clearance updated to ${status}`);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const submitSettlement = async (e: React.FormEvent, finalize: boolean) => {
    e.preventDefault();
    try {
      const res = await api.post(`/exit/resignations/${selected.id}/settlement`, {
        ...form,
        finalize,
      });
      toast(
        finalize
          ? `Exit completed! Relieving Letter: ${res.relievingLetterNo} · Account deactivated.`
          : `F&F settlement calculated: ${formatINR(res.settlement.netPayable)}`,
      );
      setModal(null);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exit Management & Full & Final Settlement"
        description="Resignations, notice period tracking, IT/Finance/HR/Manager clearances, F&F calculation & relieving letters"
        actions={
          <Button size="sm" onClick={() => { setForm({ noticePeriodDays: 30, reasonCategory: "BETTER_OPPORTUNITY" }); setModal("resign"); }}>
            <Plus className="h-3.5 w-3.5" /> Submit Resignation
          </Button>
        }
      />

      {resignations.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="No active exit cases"
              description="Submit a resignation to test the automated 4-department clearance, F&F settlement, and relieving letter workflow."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {resignations.map((r) => (
            <Card key={r.id}>
              <CardHeader>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-lg">
                        {r.employee.firstName} {r.employee.lastName} ({r.employee.employeeCode})
                      </CardTitle>
                      <StatusBadge status={r.status} />
                    </div>
                    <CardDescription>
                      {r.employee.designation?.title} · Last Working Date: {formatDate(r.lastWorkingDate)} · Notice: {r.noticePeriodDays} days · Reason: {r.reasonCategory.replace("_", " ")}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canClear && ["SUBMITTED", "MANAGER_APPROVED"].includes(r.status) && (
                      <>
                        <Button size="sm" variant="success" onClick={() => reviewResign(r.id, "APPROVE")}>
                          Approve & Start Clearance
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => reviewResign(r.id, "REJECT")}>
                          Reject
                        </Button>
                      </>
                    )}
                    {canSettle && ["IN_CLEARANCE", "SETTLED"].includes(r.status) && (
                      <Button size="sm" onClick={() => { setSelected(r); setForm({}); setModal("settlement"); }}>
                        <Calculator className="h-3.5 w-3.5" /> Process F&amp;F Settlement
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {r.clearances?.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {r.clearances.map((c: any) => (
                      <div key={c.id} className="rounded-lg border p-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800">{c.department}</span>
                          <StatusBadge status={c.status} />
                        </div>
                        {canClear && c.status !== "CLEARED" && (
                          <Button size="sm" variant="outline" onClick={() => clearDept(c.id, "CLEARED")}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Mark Cleared
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {r.finalSettlement && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-emerald-900 flex items-center gap-1.5">
                        <FileCheck2 className="h-4 w-4" /> Full &amp; Final Settlement ({r.finalSettlement.status})
                      </p>
                      <p className="text-emerald-800 mt-0.5">
                        Leave Encashment: {formatINR(r.finalSettlement.leaveEncashment)} · Gratuity: {formatINR(r.finalSettlement.gratuityAmount)} · Deductions: {formatINR(Number(r.finalSettlement.noticeRecovery) + Number(r.finalSettlement.assetDeductions) + Number(r.finalSettlement.taxDeduction))}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-emerald-700">{formatINR(r.finalSettlement.netPayable)}</p>
                      {r.relievingLetterNo && <Badge variant="success">{r.relievingLetterNo}</Badge>}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modal === "resign"} onClose={() => setModal(null)} title="Submit Resignation Request">
        <form onSubmit={submitResign} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Reason Category</Label>
              <Select value={form.reasonCategory || "BETTER_OPPORTUNITY"} onChange={(e) => setForm({ ...form, reasonCategory: e.target.value })}>
                {["BETTER_OPPORTUNITY", "RELOCATION", "PERSONAL", "HIGHER_STUDIES", "COMPENSATION"].map((r) => <option key={r} value={r}>{r}</option>)}
              </Select>
            </div>
            <div><Label>Notice Period (Days)</Label><Input type="number" defaultValue={30} onChange={(e) => setForm({ ...form, noticePeriodDays: e.target.value })} /></div>
          </div>
          <div><Label>Details</Label><Textarea required onChange={(e) => setForm({ ...form, reasonDetails: e.target.value })} /></div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit">Submit</Button>
          </div>
        </form>
      </Modal>

      <Modal open={modal === "settlement"} onClose={() => setModal(null)} title="Full & Final Settlement Calculator">
        <div className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Unpaid Salary (INR)</Label><Input type="number" placeholder="Auto" onChange={(e) => setForm({ ...form, unpaidSalary: e.target.value })} /></div>
            <div><Label>Leave Encashment (INR)</Label><Input type="number" placeholder="Auto" onChange={(e) => setForm({ ...form, leaveEncashment: e.target.value })} /></div>
            <div><Label>Gratuity (INR)</Label><Input type="number" placeholder="Auto (≥5 yrs)" onChange={(e) => setForm({ ...form, gratuityAmount: e.target.value })} /></div>
            <div><Label>Notice Recovery (INR)</Label><Input type="number" defaultValue={0} onChange={(e) => setForm({ ...form, noticeRecovery: e.target.value })} /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={(e) => submitSettlement(e, false)}>Save Draft / Approve</Button>
            <Button type="button" variant="success" onClick={(e) => submitSettlement(e, true)}>
              Finalize, Issue Letters &amp; Deactivate
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
