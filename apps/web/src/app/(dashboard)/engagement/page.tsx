"use client";

import { useEffect, useState } from "react";
import { Award, Megaphone, Calendar, CheckSquare, Plus, Workflow } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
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
  Tabs,
  Textarea,
} from "@/components/ui/primitives";

export default function EngagementPage() {
  const { hasRole } = useAuth();
  const { toast } = useToast();
  const isHr = hasRole("SUPER_ADMIN", "HR_ADMIN");

  const [tab, setTab] = useState("tasks");
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<any[]>([]);
  const [kudos, setKudos] = useState<any[]>([]);
  const [surveys, setSurveys] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [calendar, setCalendar] = useState<any[]>([]);
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [modal, setModal] = useState<"task" | "kudos" | "announcement" | null>(null);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      const [t, k, s, a, c, w, emp] = await Promise.all([
        api.get("/engagement/tasks"),
        api.get("/engagement/recognitions"),
        api.get("/engagement/surveys"),
        api.get("/engagement/announcements"),
        api.get("/engagement/calendar"),
        api.get("/engagement/workflows"),
        api.get("/employees?limit=50"),
      ]);
      setTasks(t);
      setKudos(k);
      setSurveys(s);
      setAnnouncements(a);
      setCalendar(c);
      setWorkflows(w);
      setEmployees(emp.items || []);
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markTask = async (id: string, status: string) => {
    await api.patch(`/engagement/tasks/${id}`, { status });
    toast("Task updated");
    load();
  };

  const voteSurvey = async (id: string, rating: number) => {
    await api.post(`/engagement/surveys/${id}/respond`, { rating, anonymous: true });
    toast("Thanks for your anonymous feedback!");
    load();
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (modal === "task") await api.post("/engagement/tasks", form);
      if (modal === "kudos") await api.post("/engagement/recognitions", form);
      if (modal === "announcement") await api.post("/engagement/announcements", form);
      toast("Published!");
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
        title="Engagement, Tasks & Workflows"
        description="HR tasks, recognition & kudos wall, pulse surveys, announcements, company calendar & approval workflows"
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => { setForm({ recipientId: employees[0]?.id, badge: "STAR_PERFORMER", points: 100 }); setModal("kudos"); }}>
              <Award className="h-3.5 w-3.5" /> Give Kudos
            </Button>
            {isHr && (
              <Button size="sm" variant="outline" onClick={() => { setForm({ category: "GENERAL" }); setModal("announcement"); }}>
                <Megaphone className="h-3.5 w-3.5" /> Post Announcement
              </Button>
            )}
            <Button size="sm" onClick={() => { setForm({ priority: "MEDIUM", module: "HR" }); setModal("task"); }}>
              <Plus className="h-3.5 w-3.5" /> New Task
            </Button>
          </>
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "tasks", label: "HR Tasks", count: tasks.length },
          { id: "kudos", label: "Recognition & Kudos", count: kudos.length },
          { id: "surveys", label: "Pulse Surveys", count: surveys.length },
          { id: "announcements", label: "Announcements", count: announcements.length },
          { id: "calendar", label: "Calendar", count: calendar.length },
          { id: "workflows", label: "Workflows", count: workflows.length },
        ]}
      />

      {tab === "tasks" && (
        <div className="space-y-2.5">
          {tasks.map((t) => (
            <Card key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckSquare className={`h-4 w-4 mt-1 ${t.status === "COMPLETED" ? "text-emerald-600" : "text-slate-400"}`} />
                <div>
                  <p className={`text-sm font-semibold ${t.status === "COMPLETED" ? "line-through text-slate-400" : "text-slate-900"}`}>{t.title}</p>
                  <p className="text-xs text-slate-500">
                    Module: {t.module} · Owner: {t.assignee?.fullName || "Unassigned"} · Due {formatDate(t.dueDate)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={t.priority} />
                <StatusBadge status={t.status} />
                {t.status !== "COMPLETED" && (
                  <Button size="sm" variant="success" onClick={() => markTask(t.id, "COMPLETED")}>Done</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "kudos" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {kudos.map((k) => (
            <Card key={k.id} className="p-5 bg-gradient-to-br from-amber-50/60 to-white border-amber-200/70">
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-semibold text-slate-900">🏆 {k.recipient.firstName} {k.recipient.lastName}</p>
                  <p className="text-xs text-slate-500">Recognized by {k.giver.firstName} {k.giver.lastName}</p>
                </div>
                <Badge variant="warning">+{k.points} pts · {k.badge.replace("_", " ")}</Badge>
              </div>
              <p className="text-sm text-slate-700 mt-3">{k.message}</p>
            </Card>
          ))}
        </div>
      )}

      {tab === "surveys" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {surveys.map((s) => {
            const avg = s.responses?.length
              ? (s.responses.reduce((sum: number, r: any) => sum + r.rating, 0) / s.responses.length).toFixed(1)
              : "—";
            return (
              <Card key={s.id}>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle>{s.title}</CardTitle>
                    <Badge variant="info">Avg: {avg}/5 ({s.responses?.length || 0})</Badge>
                  </div>
                  <CardDescription>{s.question}</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-slate-500 mb-2">Quick Anonymous Rating:</p>
                  <div className="flex gap-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Button key={n} size="sm" variant="outline" onClick={() => voteSurvey(s.id, n)}>
                        {n} ★
                      </Button>
                    ))}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {tab === "announcements" && (
        <div className="space-y-3">
          {announcements.map((a) => (
            <Card key={a.id} className="p-5">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-900">{a.isPinned && "📌 "}{a.title}</p>
                <Badge variant="info">{a.category}</Badge>
              </div>
              <p className="text-sm text-slate-600 mt-1.5">{a.content}</p>
              <p className="text-[11px] text-slate-400 mt-2">Posted by {a.publishedBy} · {formatDate(a.publishedAt)}</p>
            </Card>
          ))}
        </div>
      )}

      {tab === "calendar" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {calendar.map((ev) => (
            <Card key={ev.id} className="p-4">
              <div className="flex items-center justify-between">
                <Calendar className="h-4 w-4 text-blue-600" />
                <Badge variant="muted">{ev.eventType}</Badge>
              </div>
              <p className="font-semibold text-slate-900 mt-2">{ev.title}</p>
              <p className="text-xs text-slate-500 mt-1">{formatDate(ev.startDate)} · {ev.location || "Virtual"}</p>
            </Card>
          ))}
        </div>
      )}

      {tab === "workflows" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {workflows.map((w) => (
            <Card key={w.id} className="p-5">
              <div className="flex items-center justify-between mb-2">
                <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Workflow className="h-4 w-4 text-blue-600" /> {w.name}
                </p>
                <Badge variant="success">{w.module}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                {(w.stepsJson || []).map((st: any, i: number) => (
                  <Badge key={i} variant="info">L{st.level}: {st.role.replace("_", " ")}</Badge>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === "task" ? "Create HR Task" : modal === "kudos" ? "Give Recognition / Kudos" : "Post Announcement"}>
        <form onSubmit={submitForm} className="space-y-3.5">
          {modal === "task" && (
            <>
              <div><Label>Title</Label><Input required onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Module</Label><Input defaultValue="HR" onChange={(e) => setForm({ ...form, module: e.target.value })} /></div>
                <div>
                  <Label>Priority</Label>
                  <Select defaultValue="MEDIUM" onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                    {["LOW", "MEDIUM", "HIGH", "URGENT"].map((p) => <option key={p} value={p}>{p}</option>)}
                  </Select>
                </div>
              </div>
            </>
          )}
          {modal === "kudos" && (
            <>
              <div>
                <Label>Recipient</Label>
                <Select value={form.recipientId || ""} onChange={(e) => setForm({ ...form, recipientId: e.target.value })}>
                  {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</option>)}
                </Select>
              </div>
              <div>
                <Label>Badge</Label>
                <Select defaultValue="STAR_PERFORMER" onChange={(e) => setForm({ ...form, badge: e.target.value })}>
                  {["STAR_PERFORMER", "TEAM_PLAYER", "INNOVATOR", "CUSTOMER_HERO", "MENTOR"].map((b) => <option key={b} value={b}>{b}</option>)}
                </Select>
              </div>
              <div><Label>Appreciation Message</Label><Textarea required onChange={(e) => setForm({ ...form, message: e.target.value })} /></div>
            </>
          )}
          {modal === "announcement" && (
            <>
              <div><Label>Title</Label><Input required onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div><Label>Content</Label><Textarea required onChange={(e) => setForm({ ...form, content: e.target.value })} /></div>
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit">Submit</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
