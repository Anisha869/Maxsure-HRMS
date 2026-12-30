"use client";

import { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Sparkles, Award, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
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

export default function LearningPage() {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const isHr = hasRole("SUPER_ADMIN", "HR_ADMIN");

  const [tab, setTab] = useState("policies");
  const [loading, setLoading] = useState(true);
  const [policies, setPolicies] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [matrix, setMatrix] = useState<any[]>([]);
  const [recs, setRecs] = useState<any[]>([]);
  const [courseModal, setCourseModal] = useState(false);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      const [pol, crs, enr, mx, rc] = await Promise.all([
        api.get("/learning/policies"),
        api.get("/learning/courses"),
        api.get("/learning/enrollments"),
        api.get("/learning/skill-matrix"),
        api.get("/learning/recommendations"),
      ]);
      setPolicies(pol);
      setCourses(crs);
      setEnrollments(enr);
      setMatrix(mx);
      setRecs(rc);
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const ack = async (id: string) => {
    try {
      await api.post(`/learning/policies/${id}/acknowledge`);
      toast("Policy acknowledged");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const enroll = async (courseId: string) => {
    try {
      await api.post("/learning/enrollments", { courseId });
      toast("Enrolled in course");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const updateProgress = async (id: string, progressPercent: number) => {
    try {
      await api.patch(`/learning/enrollments/${id}`, { progressPercent, attendanceMarked: true });
      toast(progressPercent >= 100 ? "Completed! Certificate issued." : "Progress updated");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const createCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/learning/courses", form);
      toast("Course added to catalog");
      setCourseModal(false);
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
        title="Induction, Training & Learning"
        description="Company policies, induction tracking, courses, certificates, skill matrix & advisory AI course recommendations"
        actions={
          isHr && (
            <Button size="sm" onClick={() => { setForm({ category: "TECHNICAL", mode: "ONLINE" }); setCourseModal(true); }}>
              <Plus className="h-3.5 w-3.5" /> Add Course
            </Button>
          )
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "policies", label: "Induction Policies", count: policies.length },
          { id: "courses", label: "Course Catalog", count: courses.length },
          { id: "enrollments", label: "My / Team Trainings", count: enrollments.length },
          { id: "skills", label: "Skill Matrix", count: matrix.length },
          { id: "ai", label: "AI Recommendations", count: recs.length },
        ]}
      />

      {tab === "policies" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {policies.map((p) => {
            const acknowledged = p.acknowledgedByIds?.includes(user?.id);
            return (
              <Card key={p.id}>
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle>{p.title}</CardTitle>
                    <Badge variant={p.isMandatory ? "warning" : "muted"}>
                      {p.isMandatory ? "Mandatory" : "Optional"}
                    </Badge>
                  </div>
                  <CardDescription>{p.summary}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-xs text-slate-600 leading-relaxed">{p.content}</p>
                  <div className="flex justify-between items-center pt-1">
                    <span className="text-[11px] text-slate-400">v{p.version} · {p.acknowledgedByIds?.length || 0} acknowledged</span>
                    {acknowledged ? (
                      <Badge variant="success"><CheckCircle2 className="h-3 w-3 mr-1" /> Acknowledged</Badge>
                    ) : (
                      <Button size="sm" onClick={() => ack(p.id)}>Acknowledge Policy</Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {tab === "courses" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {courses.map((c) => (
            <Card key={c.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant={c.isInduction ? "warning" : "info"}>{c.category}</Badge>
                  <span className="text-xs text-slate-500">{Number(c.durationHours)}h · {c.mode}</span>
                </div>
                <CardTitle className="mt-2 flex items-start gap-2">
                  <BookOpen className="h-4 w-4 text-blue-600 mt-0.5 shrink-0" />
                  <span>{c.title}</span>
                </CardTitle>
                <CardDescription>{c.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1">
                  {c.skillTags?.map((t: string) => <Badge key={t} variant="muted">{t}</Badge>)}
                </div>
                <Button size="sm" variant="outline" className="w-full" onClick={() => enroll(c.id)}>
                  Enroll Now
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === "enrollments" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Course</th>
                  <th className="py-2.5 px-3">Progress</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Certificate</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {enrollments.map((en) => (
                  <tr key={en.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-medium">{en.employee.firstName} {en.employee.lastName}</td>
                    <td className="py-3 px-3">{en.course.title}</td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600" style={{ width: `${en.progressPercent}%` }} />
                        </div>
                        <span className="text-xs">{en.progressPercent}%</span>
                      </div>
                    </td>
                    <td className="py-3 px-3"><StatusBadge status={en.status} /></td>
                    <td className="py-3 px-3 font-mono text-xs">
                      {en.certificateCode ? (
                        <Badge variant="success"><Award className="h-3 w-3 mr-1" /> {en.certificateCode}</Badge>
                      ) : "—"}
                    </td>
                    <td className="py-3 px-3 text-right">
                      {en.status !== "COMPLETED" && (
                        <Button size="sm" variant="success" onClick={() => updateProgress(en.id, 100)}>
                          Complete
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "skills" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Skill</th>
                  <th className="py-2.5 px-3">Current / Required</th>
                  <th className="py-2.5 px-3">Gap Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {matrix.map((m) => {
                  const gap = m.requiredLevel - m.currentLevel;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-3 px-3 font-medium">{m.employee.firstName} {m.employee.lastName}</td>
                      <td className="py-3 px-3">{m.skill.name}</td>
                      <td className="py-3 px-3 font-mono text-xs">L{m.currentLevel} / L{m.requiredLevel}</td>
                      <td className="py-3 px-3">
                        <Badge variant={gap > 0 ? "warning" : "success"}>
                          {gap > 0 ? `Gap of ${gap} level(s)` : "Proficient"}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "ai" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recs.map((r, i) => (
            <Card key={i} className="p-5 space-y-2.5 border-blue-100">
              <div className="flex items-start justify-between">
                <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-blue-600" /> {r.course.title}
                </p>
                <Badge variant="info">{r.confidenceScore}% match</Badge>
              </div>
              <p className="text-xs text-slate-600">{r.rationale}</p>
              <Button size="sm" variant="outline" onClick={() => enroll(r.course.id)}>Enroll</Button>
            </Card>
          ))}
        </div>
      )}

      <Modal open={courseModal} onClose={() => setCourseModal(false)} title="Add Training Course">
        <form onSubmit={createCourse} className="space-y-3.5">
          <div><Label>Course Title</Label><Input required onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Category</Label>
              <Select value={form.category || "TECHNICAL"} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {["INDUCTION", "TECHNICAL", "COMPLIANCE", "LEADERSHIP", "SOFT_SKILLS"].map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
            <div><Label>Duration (Hours)</Label><Input type="number" defaultValue={4} onChange={(e) => setForm({ ...form, durationHours: e.target.value })} /></div>
          </div>
          <div><Label>Skill Tags (comma separated)</Label><Input placeholder="Security, NestJS" onChange={(e) => setForm({ ...form, skillTags: e.target.value })} /></div>
          <div><Label>Description</Label><Textarea required onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCourseModal(false)}>Cancel</Button>
            <Button type="submit">Create Course</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
