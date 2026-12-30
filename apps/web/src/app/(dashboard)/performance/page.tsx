"use client";

import { useEffect, useState } from "react";
import { Plus, Target, Award } from "lucide-react";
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
  Tabs,
  Textarea,
} from "@/components/ui/primitives";

export default function PerformancePage() {
  const { hasRole } = useAuth();
  const { toast } = useToast();
  const isMgr = hasRole("SUPER_ADMIN", "HR_ADMIN", "DEPARTMENT_MANAGER");

  const [tab, setTab] = useState("goals");
  const [loading, setLoading] = useState(true);
  const [kras, setKras] = useState<any[]>([]);
  const [goals, setGoals] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [appraisals, setAppraisals] = useState<any[]>([]);
  const [pips, setPips] = useState<any[]>([]);
  const [modal, setModal] = useState<"goal" | "kra" | "review" | null>(null);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      const [kr, gl, rv] = await Promise.all([
        api.get("/performance/kras"),
        api.get("/performance/goals"),
        api.get("/performance/reviews"),
      ]);
      setKras(kr);
      setGoals(gl);
      setReviews(rv);
      if (isMgr || hasRole("FINANCE_TEAM")) {
        const [ap, pp] = await Promise.all([
          api.get("/performance/appraisals"),
          api.get("/performance/pips"),
        ]);
        setAppraisals(ap);
        setPips(pp);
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

  const updateProgress = async (id: string, currentValue: number) => {
    try {
      await api.patch(`/performance/goals/${id}`, { currentValue });
      toast("Goal progress updated");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (modal === "goal") await api.post("/performance/goals", form);
      if (modal === "kra") await api.post("/performance/kras", form);
      if (modal === "review") await api.patch(`/performance/reviews/${selected.id}`, form);
      toast("Saved successfully");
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
        title="Performance Management"
        description="KRAs, KPIs, employee goals, 360° reviews, appraisals & Performance Improvement Plans (PIPs)"
        actions={
          <>
            {isMgr && (
              <Button size="sm" variant="outline" onClick={() => { setForm({}); setModal("kra"); }}>
                <Plus className="h-3.5 w-3.5" /> Add KRA
              </Button>
            )}
            <Button size="sm" onClick={() => { setForm({ targetValue: 100 }); setModal("goal"); }}>
              <Target className="h-3.5 w-3.5" /> New Goal
            </Button>
          </>
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "goals", label: "Employee Goals", count: goals.length },
          { id: "reviews", label: "Reviews", count: reviews.length },
          { id: "kras", label: "KRAs & KPIs", count: kras.length },
          ...(isMgr ? [{ id: "appraisals", label: "Appraisals", count: appraisals.length }, { id: "pips", label: "PIPs", count: pips.length }] : []),
        ]}
      />

      {tab === "goals" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => (
            <Card key={g.id} className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{g.title}</p>
                  <p className="text-xs text-slate-500">
                    {g.employee.firstName} {g.employee.lastName} · {g.cycleLabel}
                  </p>
                </div>
                <StatusBadge status={g.status} />
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-500">Progress</span>
                  <span className="font-semibold">{g.progressPct}%</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-600 transition-all" style={{ width: `${g.progressPct}%` }} />
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <Button size="sm" variant="outline" onClick={() => updateProgress(g.id, Math.min(Number(g.targetValue), Number(g.currentValue) + 15))}>
                  +15% Progress
                </Button>
                <Button size="sm" variant="success" onClick={() => updateProgress(g.id, Number(g.targetValue))}>
                  Mark Complete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "reviews" && (
        <div className="space-y-4">
          {reviews.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-slate-900">
                      {r.employee.firstName} {r.employee.lastName} — {r.cycleLabel}
                    </p>
                    <StatusBadge status={r.status} />
                    {r.ratingLabel && <StatusBadge status={r.ratingLabel} />}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Self: <strong>{r.selfScore ? Number(r.selfScore) : "—"}</strong> · Manager: <strong>{r.managerScore ? Number(r.managerScore) : "—"}</strong> · Final: <strong className="text-blue-700">{r.finalScore ? Number(r.finalScore) : "—"}</strong>/5
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelected(r);
                    setForm({
                      selfScore: r.selfScore || 4,
                      selfComments: r.selfComments || "",
                      managerScore: r.managerScore || 4.2,
                      managerComments: r.managerComments || "",
                    });
                    setModal("review");
                  }}
                >
                  <Award className="h-3.5 w-3.5" /> Evaluate
                </Button>
              </div>
              {r.managerComments && (
                <p className="text-xs text-slate-600 mt-3 rounded-lg bg-slate-50 border p-3">
                  <strong>Manager feedback:</strong> {r.managerComments}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      {tab === "kras" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {kras.map((k) => (
            <Card key={k.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{k.title}</CardTitle>
                  <Badge variant="info">Weight: {k.weightage}%</Badge>
                </div>
                <CardDescription>{k.department?.name || "All Departments"} · FY {k.cycleYear}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {k.kpis?.map((kpi: any) => (
                  <div key={kpi.id} className="rounded-lg border p-2.5 text-xs flex justify-between">
                    <span className="font-medium">{kpi.title}</span>
                    <span className="text-slate-500">Target: {Number(kpi.targetValue)}{kpi.metricUnit}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === "appraisals" && (
        <Card className="p-5 space-y-3">
          {appraisals.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">No appraisals submitted yet.</p>
          ) : (
            appraisals.map((a) => (
              <div key={a.id} className="rounded-lg border p-3 flex justify-between items-center text-sm">
                <div>
                  <p className="font-semibold">{a.employee.firstName} {a.employee.lastName}</p>
                  <p className="text-xs text-slate-500">{formatINR(a.currentCtc)} → {formatINR(a.proposedCtc)} (+{Number(a.incrementPercent)}%)</p>
                </div>
                <StatusBadge status={a.status} />
              </div>
            ))
          )}
        </Card>
      )}

      {tab === "pips" && (
        <Card className="p-5 space-y-3">
          {pips.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">No active Performance Improvement Plans.</p>
          ) : (
            pips.map((p) => (
              <div key={p.id} className="rounded-lg border p-3 text-sm">
                <p className="font-semibold">{p.employee.firstName} {p.employee.lastName}</p>
                <p className="text-xs text-slate-600">{p.reason}</p>
              </div>
            ))
          )}
        </Card>
      )}

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === "goal" ? "Create Goal" : modal === "kra" ? "Add KRA" : "Submit Performance Evaluation"}>
        <form onSubmit={submitForm} className="space-y-3.5">
          {modal === "goal" && (
            <>
              <div><Label>Goal Title</Label><Input required onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Cycle</Label><Input defaultValue="Q4 2026" onChange={(e) => setForm({ ...form, cycleLabel: e.target.value })} /></div>
                <div><Label>Target Value</Label><Input type="number" defaultValue={100} onChange={(e) => setForm({ ...form, targetValue: e.target.value })} /></div>
              </div>
            </>
          )}
          {modal === "kra" && (
            <>
              <div><Label>KRA Title</Label><Input required onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div><Label>Weightage (%)</Label><Input type="number" defaultValue={25} onChange={(e) => setForm({ ...form, weightage: e.target.value })} /></div>
              <div><Label>Description</Label><Textarea onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            </>
          )}
          {modal === "review" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Self Score (1-5)</Label><Input type="number" step="0.1" min={1} max={5} value={form.selfScore || ""} onChange={(e) => setForm({ ...form, selfScore: e.target.value })} /></div>
                {isMgr && <div><Label>Manager Score (1-5)</Label><Input type="number" step="0.1" min={1} max={5} value={form.managerScore || ""} onChange={(e) => setForm({ ...form, managerScore: e.target.value })} /></div>}
              </div>
              <div><Label>Self Assessment</Label><Textarea value={form.selfComments || ""} onChange={(e) => setForm({ ...form, selfComments: e.target.value })} /></div>
              {isMgr && <div><Label>Manager Evaluation</Label><Textarea value={form.managerComments || ""} onChange={(e) => setForm({ ...form, managerComments: e.target.value })} /></div>}
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
