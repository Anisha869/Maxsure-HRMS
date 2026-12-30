"use client";

import { useEffect, useState } from "react";
import { Plus, Search, Laptop, Shield, Eye, ArrowRightLeft, MapPin } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatDateTime, formatINR, initials } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  Label,
  LoadingSpinner,
  Modal,
  PageHeader,
  Select,
  StatusBadge,
  TableWrap,
  Tabs,
} from "@/components/ui/primitives";

export default function EmployeesPage() {
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const canViewDirectory = hasPermission("employees.profile.view");
  const canCreateEmp = hasPermission("employees.profile.create");
  const canTransfer = hasPermission("employees.transfer.manage");
  const canViewAssets = hasPermission("assets.inventory.view");
  const canManageAssets = hasPermission("assets.inventory.manage");
  const canViewRequests = hasPermission("assets.requests.view") || hasPermission("assets.requests.create");
  const canApproveRequests = hasPermission("assets.requests.approve");
  const canViewDepts = hasPermission("organization.company.view");

  const defaultTab = canViewDirectory ? "directory" : canViewAssets ? "assets" : "requests";
  const [tab, setTab] = useState(defaultTab);
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [assetRequests, setAssetRequests] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [profile, setProfile] = useState<any>(null);
  const [modal, setModal] = useState<"emp" | "asset" | "transfer" | null>(null);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      const [empRes, ast, reqs, depts] = await Promise.all([
        canViewDirectory
          ? api.get(`/employees?search=${encodeURIComponent(search)}&limit=100`).catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] }),
        canViewAssets ? api.get("/employees/assets/all").catch(() => []) : Promise.resolve([]),
        canViewRequests ? api.get("/employees/asset-requests").catch(() => []) : Promise.resolve([]),
        canViewDepts ? api.get("/organization/departments").catch(() => []) : Promise.resolve([]),
      ]);
      setEmployees(empRes.items || []);
      setAssets(Array.isArray(ast) ? ast : []);
      setAssetRequests(Array.isArray(reqs) ? reqs : []);
      setDepartments(Array.isArray(depts) ? depts : []);
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [search]);

  const openProfile = async (id: string) => {
    try {
      setProfile(await api.get(`/employees/${id}`));
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const assignAsset = async (assetId: string, employeeId: string) => {
    try {
      await api.patch(`/employees/assets/${assetId}/assign`, {
        employeeId: employeeId || null,
        status: employeeId ? "ASSIGNED" : "AVAILABLE",
      });
      toast("Asset assignment updated");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const fulfillReq = async (id: string, status: string) => {
    try {
      await api.patch(`/employees/asset-requests/${id}`, { status });
      toast(`Asset request ${status.toLowerCase()}`);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const submitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (modal === "emp") {
        await api.post("/employees", form);
        toast("Employee profile created");
      } else if (modal === "asset") {
        await api.post("/employees/assets", form);
        toast("IT Asset added to inventory");
      } else if (modal === "transfer") {
        await api.post(`/employees/${profile.id}/transfer`, form);
        toast("Transfer / promotion recorded in employee history");
        setProfile(null);
      }
      setModal(null);
      setForm({});
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const visibleTabs = [
    ...(canViewDirectory ? [{ id: "directory", label: "Employee Directory", count: employees.length }] : []),
    ...(canViewAssets ? [{ id: "assets", label: "IT Asset Inventory", count: assets.length }] : []),
    ...(canViewRequests ? [{ id: "requests", label: "Asset & Access Requests", count: assetRequests.length }] : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={canViewDirectory ? "Employees & Full Profiles" : "IT Assets & Requests"}
        description={
          canViewDirectory
            ? "Complete employee directory including all roles (HR, Managers, Employees, Interviewers, IT, Finance) with full lifecycle profiles"
            : "Manage company laptop/device inventory and onboarding/exit IT requests"
        }
        actions={
          <>
            {canManageAssets && (
              <Button size="sm" variant="outline" onClick={() => { setForm({}); setModal("asset"); }}>
                <Laptop className="h-3.5 w-3.5" /> Add Asset
              </Button>
            )}
            {canCreateEmp && (
              <Button size="sm" onClick={() => { setForm({ departmentId: departments[0]?.id }); setModal("emp"); }}>
                <Plus className="h-3.5 w-3.5" /> Add Employee
              </Button>
            )}
          </>
        }
      />

      {visibleTabs.length > 0 && (
        <Tabs active={tab} onChange={setTab} tabs={visibleTabs} />
      )}

      {tab === "directory" && canViewDirectory && (
        <Card>
          <div className="p-4 border-b flex items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, code, or email..."
                className="pl-9"
              />
            </div>
            <span className="text-xs text-slate-500 ml-auto">
              Showing {employees.length} employee(s)
            </span>
          </div>
          <CardContent className="pt-2">
            {loading ? (
              <LoadingSpinner />
            ) : (
              <TableWrap>
                <thead>
                  <tr className="border-b text-xs uppercase text-slate-500">
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">ID</th>
                    <th className="py-2.5 px-3">Role(s)</th>
                    <th className="py-2.5 px-3">Department / Branch</th>
                    <th className="py-2.5 px-3">Designation</th>
                    <th className="py-2.5 px-3">Phone</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {employees.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center shrink-0">
                            {initials(`${e.firstName} ${e.lastName}`)}
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">{e.firstName} {e.lastName}</p>
                            <p className="text-xs text-slate-500">{e.workEmail}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs">{e.employeeCode}</td>
                      <td className="py-3 px-3">
                        <div className="flex flex-wrap gap-1">
                          {e.user?.userRoles?.length ? (
                            e.user.userRoles.map((ur: any) => (
                              <Badge key={ur.role.code} variant="info">{ur.role.name}</Badge>
                            ))
                          ) : (
                            <Badge variant="muted">No Login</Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        <p>{e.department?.name || "—"}</p>
                        <p className="text-[11px] text-slate-400">{e.branch?.name || "—"}</p>
                      </td>
                      <td className="py-3 px-3 text-slate-600 text-xs">{e.designation?.title || "—"}</td>
                      <td className="py-3 px-3 text-xs text-slate-600">{e.phone || "—"}</td>
                      <td className="py-3 px-3"><StatusBadge status={e.status} /></td>
                      <td className="py-3 px-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => openProfile(e.id)}>
                          <Eye className="h-3.5 w-3.5" /> Full Profile
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "assets" && canViewAssets && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Tag</th>
                  <th className="py-2.5 px-3">Asset</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Assigned To</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {assets.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-mono text-xs">{a.assetTag}</td>
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{a.name}</p>
                      <p className="text-xs text-slate-500">{a.brand} · SN: {a.serialNumber || "—"}</p>
                    </td>
                    <td className="py-3 px-3"><Badge variant="muted">{a.category}</Badge></td>
                    <td className="py-3 px-3"><StatusBadge status={a.status} /></td>
                    <td className="py-3 px-3">
                      <span className="text-xs text-slate-600">
                        {a.employee ? `${a.employee.firstName} ${a.employee.lastName} (${a.employee.employeeCode})` : "Available"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "requests" && canViewRequests && (
        <Card>
          <CardContent className="pt-5 space-y-3">
            {assetRequests.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No asset or access requests yet.</p>
            ) : (
              assetRequests.map((req) => (
                <div key={req.id} className="rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-sm text-slate-900">{req.requestedFor}</p>
                      <Badge variant="info">{req.category}</Badge>
                      <StatusBadge status={req.status} />
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{req.description}</p>
                  </div>
                  {canApproveRequests && req.status === "PENDING" && (
                    <div className="flex gap-2">
                      <Button size="sm" variant="success" onClick={() => fulfillReq(req.id, "APPROVED")}>
                        Fulfill
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => fulfillReq(req.id, "REJECTED")}>
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}

      {/* Full Employee Detail Modal */}
      <Modal
        open={Boolean(profile)}
        onClose={() => setProfile(null)}
        title={profile ? `${profile.firstName} ${profile.lastName} (${profile.employeeCode})` : ""}
        description={
          profile
            ? `${profile.designation?.title || "Team Member"} · ${profile.department?.name || "General"} · ${profile.branch?.name || "HQ"}`
            : ""
        }
        maxWidth="max-w-3xl"
      >
        {profile && (
          <div className="space-y-5 text-sm">
            {/* Personal & Employment */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 border p-4 text-xs">
              <div><p className="text-slate-500">Work Email</p><p className="font-medium mt-0.5 break-all">{profile.workEmail}</p></div>
              <div><p className="text-slate-500">Personal Email</p><p className="font-medium mt-0.5 break-all">{profile.personalEmail || "—"}</p></div>
              <div><p className="text-slate-500">Phone</p><p className="font-medium mt-0.5">{profile.phone || "—"}</p></div>
              <div><p className="text-slate-500">Joined</p><p className="font-medium mt-0.5">{formatDate(profile.joinDate)}</p></div>
              <div><p className="text-slate-500">Employment Type</p><p className="font-medium mt-0.5">{profile.employmentType?.replace("_", " ")}</p></div>
              <div><p className="text-slate-500">Status</p><div className="mt-0.5"><StatusBadge status={profile.status} /></div></div>
              <div><p className="text-slate-500">Date of Birth</p><p className="font-medium mt-0.5">{formatDate(profile.dateOfBirth)}</p></div>
              <div><p className="text-slate-500">Gender / Blood Group</p><p className="font-medium mt-0.5">{profile.gender || "—"} / {profile.bloodGroup || "—"}</p></div>
              <div><p className="text-slate-500">Location</p><p className="font-medium mt-0.5">{profile.location || "—"}</p></div>
              <div><p className="text-slate-500">Shift</p><p className="font-medium mt-0.5">{profile.shift ? `${profile.shift.name} (${profile.shift.startTime}-${profile.shift.endTime})` : "—"}</p></div>
              <div><p className="text-slate-500">Reporting Manager</p><p className="font-medium mt-0.5">{profile.reportingManager ? `${profile.reportingManager.firstName} ${profile.reportingManager.lastName}` : "—"}</p></div>
              <div><p className="text-slate-500">Account / Roles</p><p className="font-medium mt-0.5">{profile.user ? `${profile.user.status} · ${profile.user.userRoles?.map((ur: any) => ur.role.name).join(", ")}` : "No Login"}</p></div>
              {profile.user?.lastLoginAt && (
                <div><p className="text-slate-500">Last Login</p><p className="font-medium mt-0.5">{formatDateTime(profile.user.lastLoginAt)}</p></div>
              )}
              {profile.probationEndDate && (
                <div><p className="text-slate-500">Probation Ends</p><p className="font-medium mt-0.5">{formatDate(profile.probationEndDate)}</p></div>
              )}
              {profile.annualCtc !== undefined && (
                <div><p className="text-slate-500">Annual CTC</p><p className="font-semibold text-emerald-700 mt-0.5">{formatINR(profile.annualCtc)}</p></div>
              )}
            </div>

            {/* Sensitive IDs & Banking */}
            {(profile.panMasked || profile.aadhaarMasked || profile.bankAccountMasked || profile.uanMasked) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5 mb-2">
                  <Shield className="h-3.5 w-3.5" /> Encrypted Sensitive Identifiers &amp; Bank Details
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                  <div><p className="text-slate-500 font-sans">PAN</p>{profile.panMasked || "—"}</div>
                  <div><p className="text-slate-500 font-sans">Aadhaar</p>{profile.aadhaarMasked || "—"}</div>
                  <div><p className="text-slate-500 font-sans">UAN</p>{profile.uanMasked || "—"}</div>
                  <div><p className="text-slate-500 font-sans">Bank ({profile.bankName || "—"})</p>{profile.bankAccountMasked || "—"} {profile.bankIfsc ? `(${profile.bankIfsc})` : ""}</div>
                </div>
              </div>
            )}

            {/* Recent Attendance with GPS */}
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 mb-2">
                Recent Attendance &amp; GPS Location ({profile.attendanceRecords?.length || 0})
              </p>
              {profile.attendanceRecords?.length ? (
                <div className="space-y-1.5">
                  {profile.attendanceRecords.map((att: any) => (
                    <div key={att.id} className="rounded-lg border p-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{formatDate(att.date)}</span>
                        <StatusBadge status={att.status} />
                        <span className="text-slate-500">{Number(att.workHours).toFixed(1)}h</span>
                      </div>
                      {att.checkInLat && att.checkInLng ? (
                        <a
                          href={`https://www.google.com/maps?q=${att.checkInLat},${att.checkInLng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {Number(att.checkInLat).toFixed(4)}, {Number(att.checkInLng).toFixed(4)}
                        </a>
                      ) : (
                        <span className="text-slate-400">{att.checkInLocation || "No GPS"}</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No attendance logged yet.</p>
              )}
            </div>

            {/* Leave Balances */}
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Leave Balances</p>
              {profile.leaveBalances?.length ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {profile.leaveBalances.map((lb: any) => {
                    const avail = Number(lb.allocated) + Number(lb.carriedOver) - Number(lb.used) - Number(lb.pending);
                    return (
                      <div key={lb.id} className="rounded-lg border p-2.5 text-xs bg-slate-50">
                        <p className="font-semibold text-slate-800">{lb.leaveType.code}</p>
                        <p className="text-slate-500">Avail: <strong className="text-emerald-700">{avail}</strong> / {Number(lb.allocated)}</p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No leave balances configured.</p>
              )}
            </div>

            {/* Assets, Documents, Skills, Trainings */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Assigned Assets ({profile.assets?.length || 0})</p>
                <div className="flex flex-wrap gap-1.5">
                  {profile.assets?.length ? profile.assets.map((a: any) => (
                    <Badge key={a.id} variant="info">{a.assetTag}: {a.name}</Badge>
                  )) : <p className="text-xs text-slate-500">No assets assigned.</p>}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Documents ({profile.documents?.length || 0})</p>
                <div className="space-y-1">
                  {profile.documents?.length ? profile.documents.map((d: any) => (
                    <div key={d.id} className="text-xs flex justify-between border rounded px-2.5 py-1.5">
                      <span>{d.title} ({d.docType})</span>
                      <StatusBadge status={d.verificationStatus} />
                    </div>
                  )) : <p className="text-xs text-slate-500">No documents uploaded.</p>}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Trainings ({profile.trainings?.length || 0})</p>
                <div className="space-y-1">
                  {profile.trainings?.length ? profile.trainings.map((t: any) => (
                    <div key={t.id} className="text-xs flex justify-between border rounded px-2.5 py-1.5">
                      <span>{t.course?.title}</span>
                      <StatusBadge status={t.status} />
                    </div>
                  )) : <p className="text-xs text-slate-500">No trainings assigned.</p>}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Performance Reviews ({profile.performanceReviews?.length || 0})</p>
                <div className="space-y-1">
                  {profile.performanceReviews?.length ? profile.performanceReviews.map((rv: any) => (
                    <div key={rv.id} className="text-xs flex justify-between border rounded px-2.5 py-1.5">
                      <span>{rv.cycleLabel} ({rv.finalScore ? `${Number(rv.finalScore)}/5` : "Pending"})</span>
                      <StatusBadge status={rv.status} />
                    </div>
                  )) : <p className="text-xs text-slate-500">No reviews recorded.</p>}
                </div>
              </div>
            </div>

            {/* History */}
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 mb-2">Employment History</p>
              <div className="space-y-2">
                {profile.history?.map((h: any) => (
                  <div key={h.id} className="rounded-lg border p-2.5 text-xs flex justify-between">
                    <div>
                      <p className="font-semibold text-slate-800">{h.title}</p>
                      <p className="text-slate-500">{h.notes || `${h.fromValue || ""} → ${h.toValue || ""}`}</p>
                    </div>
                    <span className="text-slate-400">{formatDate(h.effectiveDate)}</span>
                  </div>
                ))}
              </div>
            </div>

            {canTransfer && (
              <div className="flex justify-end">
                <Button size="sm" variant="outline" onClick={() => { setForm({ eventType: "PROMOTION", departmentId: profile.departmentId }); setModal("transfer"); }}>
                  <ArrowRightLeft className="h-3.5 w-3.5" /> Record Transfer / Promotion
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === "emp" ? "Add Employee" : modal === "asset" ? "Add IT Asset" : "Transfer / Promotion"}>
        <form onSubmit={submitModal} className="space-y-3.5">
          {modal === "emp" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>First Name</Label><Input required onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></div>
                <div><Label>Last Name</Label><Input required onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></div>
              </div>
              <div><Label>Work Email</Label><Input type="email" required onChange={(e) => setForm({ ...form, workEmail: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Department</Label>
                  <Select value={form.departmentId || ""} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </div>
                <div><Label>Annual CTC (INR)</Label><Input type="number" defaultValue={1200000} onChange={(e) => setForm({ ...form, annualCtc: e.target.value })} /></div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.createLogin)}
                    onChange={(e) => setForm({ ...form, createLogin: e.target.checked, roleCode: form.roleCode || "EMPLOYEE" })}
                  />
                  Create login credentials immediately (so this employee can sign in)
                </label>
                {form.createLogin && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Role</Label>
                      <Select value={form.roleCode || "EMPLOYEE"} onChange={(e) => setForm({ ...form, roleCode: e.target.value })}>
                        <option value="EMPLOYEE">Employee</option>
                        <option value="HR_ADMIN">HR Admin</option>
                        <option value="DEPARTMENT_MANAGER">Department Manager</option>
                        <option value="INTERVIEWER">Interviewer</option>
                        <option value="IT_TEAM">IT Team</option>
                        <option value="FINANCE_TEAM">Finance Team</option>
                      </Select>
                    </div>
                    <div>
                      <Label>Password (min 8 chars)</Label>
                      <Input type="password" required minLength={8} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
          {modal === "asset" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Asset Tag</Label><Input required placeholder="AST-LAP-010" onChange={(e) => setForm({ ...form, assetTag: e.target.value })} /></div>
                <div>
                  <Label>Category</Label>
                  <Select defaultValue="LAPTOP" onChange={(e) => setForm({ ...form, category: e.target.value })}>
                    {["LAPTOP", "MONITOR", "PHONE", "ACCESS_CARD", "HEADSET", "SOFTWARE_LICENSE"].map((c) => <option key={c} value={c}>{c}</option>)}
                  </Select>
                </div>
              </div>
              <div><Label>Asset Name</Label><Input required placeholder="MacBook Pro 14" onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Brand</Label><Input onChange={(e) => setForm({ ...form, brand: e.target.value })} /></div>
                <div><Label>Serial Number</Label><Input onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></div>
              </div>
            </>
          )}
          {modal === "transfer" && (
            <>
              <div>
                <Label>Event Type</Label>
                <Select value={form.eventType || "PROMOTION"} onChange={(e) => setForm({ ...form, eventType: e.target.value })}>
                  {["PROMOTION", "TRANSFER", "MANAGER_CHANGE", "SALARY_REVISION"].map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </div>
              <div><Label>Title / Reason</Label><Input required placeholder="Promoted to Tech Lead" onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
              <div>
                <Label>New Department</Label>
                <Select value={form.departmentId || ""} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </div>
              <div><Label>New Annual CTC (optional)</Label><Input type="number" onChange={(e) => setForm({ ...form, annualCtc: e.target.value })} /></div>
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
