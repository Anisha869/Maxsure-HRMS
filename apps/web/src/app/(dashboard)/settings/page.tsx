"use client";

import { useEffect, useState } from "react";
import { Shield, Plus, Trash2, Eye, CheckSquare, Square, Save, History } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { DataScope, formatRoleLabel } from "@/types";
import { formatDateTime } from "@/lib/utils";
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
} from "@/components/ui/primitives";

const DATA_SCOPES: DataScope[] = ["ALL", "BRANCH", "DEPARTMENT", "TEAM", "SELF"];

export default function SettingsPage() {
  const { hasPermission, hasAnyPermission, refreshUser } = useAuth();
  const { toast } = useToast();
  const canManageRoles = hasPermission("rbac.roles.manage");
  const canViewRoles = hasPermission("rbac.roles.view");
  const canManageUsers = hasPermission("rbac.users.manage");
  const canApproveUsers = hasAnyPermission("rbac.users.manage", "employees.profile.create");
  const canViewAudit = hasPermission("audit.logs.view");

  const [tab, setTab] = useState(canViewRoles ? "roles" : "users");
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any>({ byModule: {}, permissions: [] });
  const [users, setUsers] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Active role editor
  const [selectedRole, setSelectedRole] = useState<any>(null);
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [editScope, setEditScope] = useState<DataScope>("SELF");
  const [editApproval, setEditApproval] = useState<number>(0);
  const [savingRole, setSavingRole] = useState(false);

  // Modals
  const [newRoleModal, setNewRoleModal] = useState(false);
  const [newRoleForm, setNewRoleForm] = useState<any>({ name: "", description: "", dataScope: "DEPARTMENT", approvalLevel: 0 });
  const [userModal, setUserModal] = useState(false);
  const [userForm, setUserForm] = useState<any>({ roles: ["EMPLOYEE"] });
  const [assignUser, setAssignUser] = useState<any>(null);
  const [assignRoles, setAssignRoles] = useState<string[]>([]);
  const [assignDeptIds, setAssignDeptIds] = useState<string[]>([]);
  const [assignBranchIds, setAssignBranchIds] = useState<string[]>([]);
  const [effectivePreview, setEffectivePreview] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [rList, cat, uList, hist, depts, brs] = await Promise.all([
        canViewRoles ? api.get("/rbac/roles").catch(() => []) : Promise.resolve([]),
        canViewRoles ? api.get("/rbac/catalog").catch(() => ({ byModule: {}, permissions: [] })) : Promise.resolve({ byModule: {}, permissions: [] }),
        api.get("/auth/users"),
        canViewRoles ? api.get("/rbac/history").catch(() => []) : Promise.resolve([]),
        api.get("/organization/departments").catch(() => []),
        api.get("/organization/branches").catch(() => []),
      ]);
      setRoles(rList);
      setCatalog(cat);
      setUsers(uList);
      setHistory(hist);
      setDepartments(depts);
      setBranches(brs);

      if (canViewAudit) {
        api.get("/audit-logs?limit=100").then(setAuditLogs).catch(() => {});
      }

      const pick = selectedRole ? rList.find((r: any) => r.id === selectedRole.id) || rList[0] : rList[0];
      if (pick) selectRoleForEdit(pick);
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const selectRoleForEdit = (role: any) => {
    setSelectedRole(role);
    setEditPerms(role.permissions || []);
    setEditScope(role.dataScope || "SELF");
    setEditApproval(role.approvalLevel || 0);
  };

  const togglePerm = (code: string) => {
    if (!canManageRoles) return;
    setEditPerms((prev) =>
      prev.includes(code) ? prev.filter((p) => p !== code) : [...prev, code],
    );
  };

  const toggleModuleAll = (moduleCodes: string[]) => {
    if (!canManageRoles) return;
    const allEnabled = moduleCodes.every((c) => editPerms.includes(c));
    if (allEnabled) {
      setEditPerms((prev) => prev.filter((p) => !moduleCodes.includes(p)));
    } else {
      setEditPerms((prev) => Array.from(new Set([...prev, ...moduleCodes])));
    }
  };

  const saveRolePermissions = async () => {
    if (!selectedRole) return;
    setSavingRole(true);
    try {
      await api.patch(`/rbac/roles/${selectedRole.id}`, {
        permissions: editPerms,
        dataScope: editScope,
        approvalLevel: Number(editApproval),
        reason: "Updated via dynamic RBAC console",
      });
      toast(`Saved ${editPerms.length} permissions for ${selectedRole.name}`);
      await refreshUser();
      load();
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setSavingRole(false);
    }
  };

  const createRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.post("/rbac/roles", {
        ...newRoleForm,
        approvalLevel: Number(newRoleForm.approvalLevel),
        permissions: ["analytics.dashboard.view", "attendance.self.use", "leave.self.apply", "payroll.payslips.self_view"],
      });
      toast(`Custom role "${created.name}" created`);
      setNewRoleModal(false);
      setNewRoleForm({ name: "", description: "", dataScope: "DEPARTMENT", approvalLevel: 0 });
      await load();
      selectRoleForEdit(created);
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const deleteRole = async (role: any) => {
    try {
      await api.delete(`/rbac/roles/${role.id}`);
      toast(`Deleted custom role "${role.name}"`);
      setSelectedRole(null);
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/auth/users", userForm);
      toast("User created");
      setUserModal(false);
      setUserForm({ roles: ["EMPLOYEE"] });
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const openAssign = (u: any) => {
    setAssignUser(u);
    setAssignRoles(u.roles || []);
    setAssignDeptIds(u.departmentIds || []);
    setAssignBranchIds(u.branchIds || []);
  };

  const saveUserAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.patch(`/rbac/users/${assignUser.id}/assignments`, {
        roles: assignRoles,
        departmentIds: assignDeptIds,
        branchIds: assignBranchIds,
        reason: "Updated from RBAC Users panel",
      });
      toast(`Updated role & data scope for ${assignUser.fullName}`);
      setAssignUser(null);
      await refreshUser();
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const approveUser = async (userId: string, action: "APPROVE" | "REJECT") => {
    try {
      await api.patch(`/auth/users/${userId}/approval`, { action });
      toast(action === "APPROVE" ? "User approved and can now sign in!" : "User request rejected.");
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const previewUser = async (userId: string) => {
    try {
      setEffectivePreview(await api.get(`/rbac/users/${userId}/effective-permissions`));
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  if (loading) return <LoadingSpinner label="Loading RBAC matrix..." />;

  const moduleEntries = Object.entries(catalog.byModule || {}) as Array<[string, any[]]>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dynamic RBAC & Security Administration"
        description="4-level access control: Module · Feature · Action · Data Scope (Company / Branch / Department / Team / Self)"
        actions={
          <>
            {canManageRoles && (
              <Button size="sm" variant="outline" onClick={() => setNewRoleModal(true)}>
                <Plus className="h-3.5 w-3.5" /> Create Custom Role
              </Button>
            )}
            {canManageUsers && (
              <Button size="sm" onClick={() => setUserModal(true)}>
                <Plus className="h-3.5 w-3.5" /> Create User
              </Button>
            )}
          </>
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          ...(canViewRoles ? [{ id: "roles", label: "Roles & Permission Matrix", count: roles.length }] : []),
          { id: "users", label: "Users & Approvals", count: users.length },
          ...(canViewRoles ? [{ id: "history", label: "Permission History", count: history.length }] : []),
          ...(canViewAudit ? [{ id: "audit", label: "System Audit Logs", count: auditLogs.length }] : []),
        ]}
      />

      {tab === "roles" && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {/* Role List Sidebar */}
          <Card className="p-3 space-y-1.5 h-fit">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-2 pt-1">
              Roles ({roles.length})
            </p>
            {roles.map((r) => (
              <button
                key={r.id}
                onClick={() => selectRoleForEdit(r)}
                className={`w-full text-left rounded-lg px-3 py-2.5 border transition-colors ${
                  selectedRole?.id === r.id
                    ? "bg-blue-50 border-blue-300 text-blue-900"
                    : "border-transparent hover:bg-slate-50 text-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{r.name}</span>
                  <Badge variant={r.isSystem ? "muted" : "info"}>
                    {r.isSystem ? "System" : "Custom"}
                  </Badge>
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Scope: {r.dataScope} · {r.permissions.length} perms · {r.userCount} users
                </p>
              </button>
            ))}
          </Card>

          {/* Permission Matrix Editor */}
          {selectedRole && (
            <Card className="lg:col-span-3">
              <CardHeader className="border-b pb-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-lg">{selectedRole.name}</CardTitle>
                      <Badge variant="info">{selectedRole.code}</Badge>
                      <Badge variant="success">{editPerms.length} / {catalog.total} effective permissions</Badge>
                    </div>
                    <CardDescription className="mt-1">{selectedRole.description}</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {canManageRoles && !selectedRole.isSystem && (
                      <Button size="sm" variant="destructive" onClick={() => deleteRole(selectedRole)}>
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </Button>
                    )}
                    {canManageRoles && (
                      <Button size="sm" onClick={saveRolePermissions} disabled={savingRole}>
                        <Save className="h-3.5 w-3.5" /> {savingRole ? "Saving..." : "Save Permissions"}
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                  <div>
                    <Label>Data Visibility Scope</Label>
                    <Select
                      value={editScope}
                      disabled={!canManageRoles}
                      onChange={(e) => setEditScope(e.target.value as DataScope)}
                    >
                      {DATA_SCOPES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label>Approval Workflow Authority</Label>
                    <Select
                      value={String(editApproval)}
                      disabled={!canManageRoles}
                      onChange={(e) => setEditApproval(Number(e.target.value))}
                    >
                      {(catalog.approvalLevels || []).map((al: any) => (
                        <option key={al.level} value={String(al.level)}>{al.label}</option>
                      ))}
                    </Select>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-5 space-y-4">
                {moduleEntries.map(([modName, perms]) => {
                  const codes = perms.map((p) => p.code);
                  const activeCount = codes.filter((c) => editPerms.includes(c)).length;
                  const allOn = activeCount === codes.length;
                  return (
                    <div key={modName} className="rounded-xl border border-slate-200 overflow-hidden">
                      <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-800">{modName}</span>
                          <Badge variant={activeCount > 0 ? "info" : "muted"}>
                            {activeCount}/{codes.length}
                          </Badge>
                        </div>
                        {canManageRoles && (
                          <button
                            type="button"
                            onClick={() => toggleModuleAll(codes)}
                            className="text-xs text-blue-600 hover:underline font-medium"
                          >
                            {allOn ? "Revoke Module" : "Enable All"}
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 p-3">
                        {perms.map((p) => {
                          const enabled = editPerms.includes(p.code);
                          return (
                            <button
                              key={p.code}
                              type="button"
                              onClick={() => togglePerm(p.code)}
                              className={`text-left flex items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
                                enabled
                                  ? "border-blue-200 bg-blue-50/50 text-slate-900"
                                  : "border-slate-100 bg-white text-slate-500 hover:bg-slate-50"
                              }`}
                            >
                              {enabled ? (
                                <CheckSquare className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                              ) : (
                                <Square className="h-4 w-4 text-slate-300 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0">
                                <p className="font-mono text-[11px] font-semibold truncate">{p.code}</p>
                                <p className="text-[11px] text-slate-500 leading-snug">{p.description}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "users" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">User</th>
                  <th className="py-2.5 px-3">Assigned Roles</th>
                  <th className="py-2.5 px-3">Extra Restrictions</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3">
                      <p className="font-medium text-slate-900">{u.fullName}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-3 space-x-1">
                      {(u.roles || []).map((rc: string) => (
                        <Badge key={rc} variant="info">{formatRoleLabel(rc)}</Badge>
                      ))}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500">
                      {u.departmentIds?.length ? `${u.departmentIds.length} dept(s)` : "Role default"}
                      {u.branchIds?.length ? ` · ${u.branchIds.length} branch(es)` : ""}
                    </td>
                    <td className="py-3 px-3"><StatusBadge status={u.status === "INVITED" ? "PENDING" : u.status} /></td>
                    <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                      {canApproveUsers && u.status === "INVITED" && (
                        <>
                          <Button size="sm" variant="success" onClick={() => approveUser(u.id, "APPROVE")}>
                            Approve
                          </Button>
                          <Button size="sm" variant="destructive" onClick={() => approveUser(u.id, "REJECT")}>
                            Reject
                          </Button>
                        </>
                      )}
                      {canViewRoles && (
                        <Button size="sm" variant="outline" onClick={() => previewUser(u.id)}>
                          <Eye className="h-3.5 w-3.5" /> Effective
                        </Button>
                      )}
                      {canManageUsers && (
                        <Button size="sm" onClick={() => openAssign(u)}>
                          Assign Roles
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

      {tab === "history" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 px-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y text-xs">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No permission changes recorded yet. Edit any role or user assignment to log changes here.
                    </td>
                  </tr>
                ) : (
                  history.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 whitespace-nowrap text-slate-500">{formatDateTime(h.createdAt)}</td>
                      <td className="py-2.5 px-3 font-medium">{h.actorEmail}</td>
                      <td className="py-2.5 px-3"><Badge variant="warning">{h.action}</Badge></td>
                      <td className="py-2.5 px-3 font-medium">{h.targetName}</td>
                      <td className="py-2.5 px-3 text-slate-500">{h.reason || "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "audit" && canViewAudit && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Timestamp</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Entity</th>
                  <th className="py-2.5 px-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y text-xs">
                {auditLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-500">{formatDateTime(l.createdAt)}</td>
                    <td className="py-2.5 px-3 font-medium">{l.userEmail || "system"}</td>
                    <td className="py-2.5 px-3"><Badge variant="muted">{l.action}</Badge></td>
                    <td className="py-2.5 px-3">{l.entity}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 max-w-xs truncate">
                      {l.changesJson ? JSON.stringify(l.changesJson) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {/* Create Custom Role Modal */}
      <Modal open={newRoleModal} onClose={() => setNewRoleModal(false)} title="Create Custom Role">
        <form onSubmit={createRole} className="space-y-3.5">
          <div><Label>Role Name</Label><Input required placeholder="e.g. Payroll Auditor" value={newRoleForm.name} onChange={(e) => setNewRoleForm({ ...newRoleForm, name: e.target.value })} /></div>
          <div><Label>Description</Label><Input value={newRoleForm.description} onChange={(e) => setNewRoleForm({ ...newRoleForm, description: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Data Scope</Label>
              <Select value={newRoleForm.dataScope} onChange={(e) => setNewRoleForm({ ...newRoleForm, dataScope: e.target.value })}>
                {DATA_SCOPES.map((s) => <option key={s} value={s}>{s}</option>)}
              </Select>
            </div>
            <div>
              <Label>Approval Level (0-4)</Label>
              <Input type="number" min={0} max={4} value={newRoleForm.approvalLevel} onChange={(e) => setNewRoleForm({ ...newRoleForm, approvalLevel: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setNewRoleModal(false)}>Cancel</Button>
            <Button type="submit"><Shield className="h-3.5 w-3.5" /> Create Role</Button>
          </div>
        </form>
      </Modal>

      {/* Create User Modal */}
      <Modal open={userModal} onClose={() => setUserModal(false)} title="Create System User">
        <form onSubmit={createUser} className="space-y-3.5">
          <div><Label>Full Name</Label><Input required onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })} /></div>
          <div><Label>Email</Label><Input type="email" required onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} /></div>
          <div><Label>Initial Password</Label><Input type="password" required minLength={8} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} /></div>
          <div>
            <Label>Primary Role</Label>
            <Select value={userForm.roles[0]} onChange={(e) => setUserForm({ ...userForm, roles: [e.target.value] })}>
              {roles.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setUserModal(false)}>Cancel</Button>
            <Button type="submit">Create User</Button>
          </div>
        </form>
      </Modal>

      {/* Assign Multiple Roles & Scope Modal */}
      <Modal open={Boolean(assignUser)} onClose={() => setAssignUser(null)} title={assignUser ? `Assign Roles — ${assignUser.fullName}` : ""}>
        <form onSubmit={saveUserAssignment} className="space-y-4">
          <div>
            <Label>Roles (multi-select supported)</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
              {roles.map((r) => {
                const checked = assignRoles.includes(r.code);
                return (
                  <label key={r.code} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer ${checked ? "bg-blue-50 border-blue-300" : "bg-white"}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAssignRoles((prev) =>
                          checked ? prev.filter((c) => c !== r.code) : [...prev, r.code],
                        )
                      }
                    />
                    <span className="font-medium">{r.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {departments.length > 0 && (
            <div>
              <Label>Restrict to Departments (optional)</Label>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {departments.map((d) => {
                  const checked = assignDeptIds.includes(d.id);
                  return (
                    <button
                      type="button"
                      key={d.id}
                      onClick={() =>
                        setAssignDeptIds((prev) =>
                          checked ? prev.filter((id) => id !== d.id) : [...prev, d.id],
                        )
                      }
                      className={`text-xs rounded-full border px-2.5 py-1 ${checked ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600"}`}
                    >
                      {d.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {branches.length > 0 && (
            <div>
              <Label>Restrict to Branches (optional)</Label>
              <div className="flex flex-wrap gap-1.5 mt-1">
                {branches.map((b) => {
                  const checked = assignBranchIds.includes(b.id);
                  return (
                    <button
                      type="button"
                      key={b.id}
                      onClick={() =>
                        setAssignBranchIds((prev) =>
                          checked ? prev.filter((id) => id !== b.id) : [...prev, b.id],
                        )
                      }
                      className={`text-xs rounded-full border px-2.5 py-1 ${checked ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600"}`}
                    >
                      {b.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAssignUser(null)}>Cancel</Button>
            <Button type="submit">Save Assignment</Button>
          </div>
        </form>
      </Modal>

      {/* Effective Permissions Preview Modal */}
      <Modal
        open={Boolean(effectivePreview)}
        onClose={() => setEffectivePreview(null)}
        title={effectivePreview ? `Effective Access — ${effectivePreview.fullName}` : ""}
        description={effectivePreview ? `Scope: ${effectivePreview.effectiveScope} · Approval Level: L${effectivePreview.approvalLevel}` : ""}
        maxWidth="max-w-2xl"
      >
        {effectivePreview && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {effectivePreview.modules?.map((m: string) => (
                <Badge key={m} variant="success">{m}</Badge>
              ))}
            </div>
            <div className="rounded-xl border bg-slate-50 p-3 max-h-72 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-[11px]">
              {effectivePreview.permissions?.map((p: string) => (
                <div key={p} className="bg-white border rounded px-2 py-1 text-slate-700">{p}</div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
