"use client";

import { useEffect, useState } from "react";
import { Plus, Sparkles, Calendar, CheckCircle2, XCircle, FileText, Briefcase } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatDateTime, formatINR } from "@/lib/utils";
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
  TableWrap,
  Tabs,
  Textarea,
} from "@/components/ui/primitives";

export default function RecruitmentPage() {
  const { hasRole } = useAuth();
  const { toast } = useToast();
  const isHr = hasRole("SUPER_ADMIN", "HR_ADMIN");
  const isMgr = hasRole("SUPER_ADMIN", "HR_ADMIN", "DEPARTMENT_MANAGER");
  const isInterviewerOnly = hasRole("INTERVIEWER") && !isMgr;

  const [tab, setTab] = useState(isInterviewerOnly ? "interviews" : "requisitions");
  const [loading, setLoading] = useState(true);
  const [requisitions, setRequisitions] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [interviews, setInterviews] = useState<any[]>([]);
  const [offers, setOffers] = useState<any[]>([]);
  const [internalJobs, setInternalJobs] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [modal, setModal] = useState<"req" | "cand" | "interview" | "feedback" | "offer" | null>(null);
  const [selected, setSelected] = useState<any>(null);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      const [reqs, apps, ivs, jobs, depts] = await Promise.all([
        api.get("/recruitment/requisitions"),
        api.get("/recruitment/applications"),
        api.get("/recruitment/interviews"),
        api.get("/recruitment/internal-jobs"),
        api.get("/organization/departments"),
      ]);
      setRequisitions(reqs);
      setApplications(apps);
      setInterviews(ivs);
      setInternalJobs(jobs);
      setDepartments(depts);
      if (hasRole("SUPER_ADMIN", "HR_ADMIN", "FINANCE_TEAM", "DEPARTMENT_MANAGER")) {
        const ofrs = await api.get("/recruitment/offers");
        setOffers(ofrs);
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

  const approveReq = async (id: string, action: "APPROVE" | "REJECT") => {
    try {
      await api.post(`/recruitment/requisitions/${id}/approve`, { action });
      toast(action === "APPROVE" ? "Requisition approved" : "Requisition rejected");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const runAiScreen = async (appId: string) => {
    try {
      const res = await api.post(`/recruitment/applications/${appId}/ai-screen`);
      toast(`Advisory match score: ${res.aiMatchScore}/100`);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const updateStage = async (appId: string, stage: string) => {
    try {
      await api.patch(`/recruitment/applications/${appId}/stage`, { stage });
      toast("Pipeline stage updated");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const updateOffer = async (id: string, status: string) => {
    try {
      await api.patch(`/recruitment/offers/${id}/status`, { status });
      toast(
        status === "ACCEPTED"
          ? "Offer accepted — Onboarding checklist & IT asset request auto-created!"
          : `Offer marked ${status}`,
      );
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (modal === "req") {
        await api.post("/recruitment/requisitions", form);
        toast("Job requisition submitted for approval");
      } else if (modal === "cand") {
        await api.post("/recruitment/candidates", form);
        toast("Candidate added & screened");
      } else if (modal === "interview") {
        await api.post("/recruitment/interviews", {
          ...form,
          applicationId: selected.id,
        });
        toast("Interview scheduled");
      } else if (modal === "feedback") {
        await api.post(`/recruitment/interviews/${selected.id}/feedback`, form);
        toast("Evaluation feedback submitted");
      } else if (modal === "offer") {
        await api.post("/recruitment/offers", {
          ...form,
          applicationId: selected.id,
        });
        toast("Offer letter generated & sent");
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
        title="Recruitment Management"
        description="Hiring requisitions, explainable AI resume screening, interviews, offers & internal job portal"
        actions={
          isMgr && (
            <>
              <Button size="sm" variant="outline" onClick={() => { setForm({ requisitionId: requisitions[0]?.id }); setModal("cand"); }}>
                <Plus className="h-3.5 w-3.5" /> Add Candidate
              </Button>
              <Button size="sm" onClick={() => { setForm({ departmentId: departments[0]?.id }); setModal("req"); }}>
                <Plus className="h-3.5 w-3.5" /> New Requisition
              </Button>
            </>
          )
        }
      />

      <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-900 flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
        <span>
          <strong>AI Governance:</strong> Resume match scores are strictly advisory to support human reviewers. Final shortlisting, interview, and hiring decisions are always made by authorized hiring personnel.
        </span>
      </div>

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "requisitions", label: "Requisitions", count: requisitions.length },
          { id: "pipeline", label: "Candidate Pipeline", count: applications.length },
          { id: "interviews", label: "Interviews", count: interviews.length },
          { id: "offers", label: "Offers", count: offers.length },
          { id: "internal", label: "Internal Job Portal", count: internalJobs.length },
        ]}
      />

      {tab === "requisitions" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Role Title</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Openings</th>
                  <th className="py-2.5 px-3">Apps</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {requisitions.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-mono text-xs">{r.code}</td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{r.title}</p>
                      <p className="text-xs text-slate-500">{r.location} · {r.minExperience}-{r.maxExperience} yrs</p>
                    </td>
                    <td className="py-3 px-3 text-slate-600">{r.department?.name}</td>
                    <td className="py-3 px-3">{r.filledCount}/{r.openings}</td>
                    <td className="py-3 px-3">{r._count?.applications || 0}</td>
                    <td className="py-3 px-3"><StatusBadge status={r.status} /></td>
                    <td className="py-3 px-3 text-right">
                      {isMgr && ["PENDING_DEPT_HEAD", "PENDING_HR", "DRAFT"].includes(r.status) && (
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" variant="success" onClick={() => approveReq(r.id, "APPROVE")}>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => approveReq(r.id, "REJECT")}>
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

      {tab === "pipeline" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {applications.map((app) => (
            <Card key={app.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{app.candidate.fullName}</CardTitle>
                    <CardDescription>
                      {app.requisition.title} · {Number(app.candidate.totalExperience)} yrs exp · {app.candidate.location || "India"}
                    </CardDescription>
                  </div>
                  <StatusBadge status={app.stage} />
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-1">
                  {app.candidate.skills?.map((s: string) => (
                    <Badge key={s} variant="muted">{s}</Badge>
                  ))}
                </div>

                <div className="rounded-lg bg-slate-50 border p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 text-blue-600" /> AI Screening Advisory
                    </span>
                    <Badge variant={(app.aiMatchScore || 0) >= 80 ? "success" : "warning"}>
                      {app.aiMatchScore ?? "—"}/100
                    </Badge>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{app.aiMatchSummary || "Run AI screening for skill match breakdown."}</p>
                </div>

                {isMgr && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button size="sm" variant="outline" onClick={() => runAiScreen(app.id)}>
                      <Sparkles className="h-3.5 w-3.5" /> Re-screen
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelected(app);
                        setForm({ round: "TECHNICAL", scheduledAt: new Date(Date.now() + 86400000).toISOString().slice(0, 16) });
                        setModal("interview");
                      }}
                    >
                      <Calendar className="h-3.5 w-3.5" /> Schedule
                    </Button>
                    {isHr && app.stage !== "JOINED" && (
                      <Button
                        size="sm"
                        onClick={() => {
                          setSelected(app);
                          setForm({ offeredCtc: app.candidate.expectedCtc || 1800000, designationText: app.requisition.title });
                          setModal("offer");
                        }}
                      >
                        <FileText className="h-3.5 w-3.5" /> Generate Offer
                      </Button>
                    )}
                    <Select
                      className="h-8 text-xs w-36 ml-auto"
                      value={app.stage}
                      onChange={(e) => updateStage(app.id, e.target.value)}
                    >
                      {["APPLIED", "SCREENED", "SHORTLISTED", "INTERVIEWING", "SELECTED", "OFFER_SENT", "REJECTED"].map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </Select>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === "interviews" && (
        <Card>
          <CardContent className="pt-5">
            {interviews.length === 0 ? (
              <EmptyState title="No interviews scheduled" />
            ) : (
              <TableWrap>
                <thead>
                  <tr className="border-b text-xs uppercase text-slate-500">
                    <th className="py-2.5 px-3">Candidate</th>
                    <th className="py-2.5 px-3">Round</th>
                    <th className="py-2.5 px-3">Interviewer</th>
                    <th className="py-2.5 px-3">Scheduled</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Evaluation</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {interviews.map((iv) => (
                    <tr key={iv.id} className="hover:bg-slate-50">
                      <td className="py-3 px-3">
                        <p className="font-medium">{iv.application.candidate.fullName}</p>
                        <p className="text-xs text-slate-500">{iv.application.requisition.title}</p>
                      </td>
                      <td className="py-3 px-3"><Badge variant="info">{iv.round}</Badge></td>
                      <td className="py-3 px-3 text-slate-600">{iv.interviewer.fullName}</td>
                      <td className="py-3 px-3 text-xs">{formatDateTime(iv.scheduledAt)}</td>
                      <td className="py-3 px-3"><StatusBadge status={iv.status} /></td>
                      <td className="py-3 px-3 text-right">
                        {iv.feedback?.length > 0 ? (
                          <StatusBadge status={iv.feedback[0].recommendation} />
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSelected(iv);
                              setForm({ technicalScore: 4, communicationScore: 4, cultureFitScore: 4, recommendation: "HIRE" });
                              setModal("feedback");
                            }}
                          >
                            Submit Feedback
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "offers" && (
        <div className="space-y-3">
          {offers.length === 0 ? (
            <Card><CardContent><EmptyState title="No offers generated yet" /></CardContent></Card>
          ) : (
            offers.map((o) => (
              <Card key={o.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">{o.offerCode}</span>
                    <StatusBadge status={o.status} />
                  </div>
                  <p className="text-base font-semibold text-slate-900 mt-1">
                    {o.application.candidate.fullName} — {o.designationText}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Offered CTC: <strong>{formatINR(o.offeredCtc)}</strong> (Fixed: {formatINR(o.fixedCtc)} · Variable: {formatINR(o.variableCtc)}) · Joining {formatDate(o.joiningDate)}
                  </p>
                  {o.onboardingRecord && (
                    <p className="text-xs text-emerald-700 mt-1">
                      Linked Onboarding: {o.onboardingRecord.status} ({o.onboardingRecord.progressPercent}%)
                    </p>
                  )}
                </div>
                {isHr && o.status === "SENT" && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="success" onClick={() => updateOffer(o.id, "ACCEPTED")}>
                      Mark Accepted → Start Onboarding
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => updateOffer(o.id, "DECLINED")}>
                      Declined
                    </Button>
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {tab === "internal" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {internalJobs.map((job) => (
            <Card key={job.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <Briefcase className="h-4 w-4 text-blue-600" /> {job.title}
                  </CardTitle>
                  <Badge variant="success">Open</Badge>
                </div>
                <CardDescription>
                  {job.department?.name} · {job.location} · {job.openings - job.filledCount} seat(s) left
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-slate-600">{job.description}</p>
                <div className="flex flex-wrap gap-1">
                  {job.requiredSkills?.map((sk: string) => (
                    <Badge key={sk} variant="info">{sk}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modals */}
      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={
          modal === "req"
            ? "Create Job Requisition"
            : modal === "cand"
              ? "Add Candidate"
              : modal === "interview"
                ? `Schedule Interview — ${selected?.candidate?.fullName}`
                : modal === "feedback"
                  ? "Submit Interview Evaluation"
                  : `Generate Offer — ${selected?.candidate?.fullName}`
        }
      >
        <form onSubmit={submitForm} className="space-y-3.5">
          {modal === "req" && (
            <>
              <div>
                <Label>Role Title</Label>
                <Input required onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Department</Label>
                  <Select value={form.departmentId || ""} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Openings</Label>
                  <Input type="number" defaultValue={1} onChange={(e) => setForm({ ...form, openings: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Location</Label>
                  <Input defaultValue="Bengaluru (Hybrid)" onChange={(e) => setForm({ ...form, location: e.target.value })} />
                </div>
                <div>
                  <Label>Min Experience (Yrs)</Label>
                  <Input type="number" defaultValue={2} onChange={(e) => setForm({ ...form, minExperience: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Required Skills (comma separated)</Label>
                <Input placeholder="TypeScript, React, NestJS" onChange={(e) => setForm({ ...form, requiredSkills: e.target.value })} />
              </div>
              <div>
                <Label>Job Description</Label>
                <Textarea required onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            </>
          )}

          {modal === "cand" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Full Name</Label>
                  <Input required onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
                </div>
                <div>
                  <Label>Email</Label>
                  <Input type="email" required onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Apply to Requisition</Label>
                  <Select value={form.requisitionId || ""} onChange={(e) => setForm({ ...form, requisitionId: e.target.value })}>
                    {requisitions.map((r) => <option key={r.id} value={r.id}>{r.code} — {r.title}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Total Experience (Yrs)</Label>
                  <Input type="number" step="0.5" defaultValue={3} onChange={(e) => setForm({ ...form, totalExperience: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Skills (comma separated)</Label>
                <Input required placeholder="TypeScript, Next.js, PostgreSQL" onChange={(e) => setForm({ ...form, skills: e.target.value })} />
              </div>
              <div>
                <Label>Resume Summary Text (used for advisory AI matching)</Label>
                <Textarea onChange={(e) => setForm({ ...form, resumeText: e.target.value })} />
              </div>
            </>
          )}

          {modal === "interview" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Interview Round</Label>
                  <Select value={form.round || "TECHNICAL"} onChange={(e) => setForm({ ...form, round: e.target.value })}>
                    {["HR", "TECHNICAL", "MANAGERIAL", "FINAL"].map((r) => <option key={r} value={r}>{r}</option>)}
                  </Select>
                </div>
                <div>
                  <Label>Duration (mins)</Label>
                  <Input type="number" defaultValue={45} onChange={(e) => setForm({ ...form, durationMins: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Date & Time</Label>
                <Input type="datetime-local" required value={form.scheduledAt || ""} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
              </div>
              <div>
                <Label>Meeting Link</Label>
                <Input defaultValue="https://meet.nexushrms.in/interview" onChange={(e) => setForm({ ...form, meetingLink: e.target.value })} />
              </div>
            </>
          )}

          {modal === "feedback" && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>Technical (1-5)</Label>
                  <Input type="number" min={1} max={5} defaultValue={4} onChange={(e) => setForm({ ...form, technicalScore: e.target.value })} />
                </div>
                <div>
                  <Label>Communication (1-5)</Label>
                  <Input type="number" min={1} max={5} defaultValue={4} onChange={(e) => setForm({ ...form, communicationScore: e.target.value })} />
                </div>
                <div>
                  <Label>Culture Fit (1-5)</Label>
                  <Input type="number" min={1} max={5} defaultValue={4} onChange={(e) => setForm({ ...form, cultureFitScore: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Recommendation</Label>
                <Select value={form.recommendation || "HIRE"} onChange={(e) => setForm({ ...form, recommendation: e.target.value })}>
                  {["STRONG_HIRE", "HIRE", "HOLD", "NO_HIRE"].map((r) => <option key={r} value={r}>{r}</option>)}
                </Select>
              </div>
              <div>
                <Label>Strengths & Notes</Label>
                <Textarea onChange={(e) => setForm({ ...form, strengths: e.target.value })} />
              </div>
            </>
          )}

          {modal === "offer" && (
            <>
              <div>
                <Label>Designation</Label>
                <Input required value={form.designationText || ""} onChange={(e) => setForm({ ...form, designationText: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Annual CTC (INR)</Label>
                  <Input type="number" required value={form.offeredCtc || ""} onChange={(e) => setForm({ ...form, offeredCtc: e.target.value })} />
                </div>
                <div>
                  <Label>Target Joining Date</Label>
                  <Input type="date" onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Negotiation Notes</Label>
                <Textarea onChange={(e) => setForm({ ...form, negotiationNotes: e.target.value })} />
              </div>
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
