"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, UserCheck, Plus, ShieldCheck, Circle } from "lucide-react";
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
  Input,
  Label,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
} from "@/components/ui/primitives";

export default function OnboardingPage() {
  const { hasRole } = useAuth();
  const { toast } = useToast();
  const isHr = hasRole("SUPER_ADMIN", "HR_ADMIN");
  const [records, setRecords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [openAdd, setOpenAdd] = useState(false);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      setRecords(await api.get("/onboarding"));
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const toggleTask = async (taskId: string, isCompleted: boolean) => {
    try {
      await api.patch(`/onboarding/tasks/${taskId}`, { isCompleted });
      toast("Checklist updated");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const verifyCheck = async (id: string, status: string) => {
    try {
      await api.patch(`/onboarding/verifications/${id}`, { status });
      toast(`Verification marked ${status}`);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const activate = async (id: string) => {
    try {
      const res = await api.post(`/onboarding/${id}/activate`, {});
      toast(`Activated! Employee ID: ${res.employeeCode} · Appointment: ${res.appointmentLetterNo}`);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/onboarding", form);
      toast("Onboarding record created");
      setOpenAdd(false);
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
        title="Employee Onboarding"
        description="Document verification, IT setup checklists, sequential Employee ID generation & automatic leave/induction provisioning"
        actions={
          isHr && (
            <Button size="sm" onClick={() => setOpenAdd(true)}>
              <Plus className="h-3.5 w-3.5" /> Add New Hire
            </Button>
          )
        }
      />

      <div className="space-y-5">
        {records.map((rec) => (
          <Card key={rec.id}>
            <CardHeader>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="text-lg">{rec.candidateName}</CardTitle>
                    <StatusBadge status={rec.status} />
                    {rec.generatedEmployeeId && (
                      <Badge variant="info">{rec.generatedEmployeeId}</Badge>
                    )}
                  </div>
                  <CardDescription>
                    {rec.candidateEmail} · Target Join: {formatDate(rec.targetJoinDate)}
                    {rec.offeredCtc ? ` · CTC ${formatINR(rec.offeredCtc)}` : ""}
                    {rec.appointmentLetterNo ? ` · Letter: ${rec.appointmentLetterNo}` : ""}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-xs font-semibold text-slate-700">{rec.progressPercent}% Complete</p>
                    <div className="w-32 h-2 bg-slate-100 rounded-full overflow-hidden mt-1">
                      <div
                        className="h-full bg-blue-600 transition-all"
                        style={{ width: `${rec.progressPercent}%` }}
                      />
                    </div>
                  </div>
                  {isHr && rec.status !== "COMPLETED" && (
                    <Button size="sm" variant="success" onClick={() => activate(rec.id)}>
                      <UserCheck className="h-3.5 w-3.5" /> Activate Employee
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Checklist Tasks */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Onboarding Checklist
                </p>
                <div className="space-y-2">
                  {rec.tasks.map((t: any) => (
                    <button
                      key={t.id}
                      onClick={() => toggleTask(t.id, !t.isCompleted)}
                      className="w-full text-left flex items-center justify-between gap-2 rounded-lg border px-3 py-2 hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        {t.isCompleted ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Circle className="h-4 w-4 text-slate-300 shrink-0" />
                        )}
                        <span className={`text-xs ${t.isCompleted ? "line-through text-slate-400" : "text-slate-800 font-medium"}`}>
                          {t.title}
                        </span>
                      </div>
                      <Badge variant="muted">{t.ownerRole.replace("_", " ")}</Badge>
                    </button>
                  ))}
                </div>
              </div>

              {/* Background Verification */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" /> Verification Records
                </p>
                <div className="space-y-2">
                  {rec.verifications.map((v: any) => (
                    <div key={v.id} className="rounded-lg border p-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">{v.verificationType.replace("_", " ")}</p>
                        <p className="text-[11px] text-slate-500">{v.institutionOrOrg}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={v.status} />
                        {isHr && v.status === "PENDING" && (
                          <Button size="sm" variant="outline" onClick={() => verifyCheck(v.id, "VERIFIED")}>
                            Verify
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Modal open={openAdd} onClose={() => setOpenAdd(false)} title="Create Onboarding Record">
        <form onSubmit={create} className="space-y-3.5">
          <div>
            <Label>Candidate Name</Label>
            <Input required onChange={(e) => setForm({ ...form, candidateName: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Email</Label>
              <Input type="email" required onChange={(e) => setForm({ ...form, candidateEmail: e.target.value })} />
            </div>
            <div>
              <Label>Phone</Label>
              <Input onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Target Join Date</Label>
              <Input type="date" required onChange={(e) => setForm({ ...form, targetJoinDate: e.target.value })} />
            </div>
            <div>
              <Label>Offered Annual CTC (INR)</Label>
              <Input type="number" onChange={(e) => setForm({ ...form, offeredCtc: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpenAdd(false)}>Cancel</Button>
            <Button type="submit">Create</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
