"use client";

import { useEffect, useState } from "react";
import { Building2, Plus, GitFork, MapPin, Layers } from "lucide-react";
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
  EmptyState,
  Input,
  Label,
  LoadingSpinner,
  Modal,
  PageHeader,
  TableWrap,
  Tabs,
} from "@/components/ui/primitives";

function OrgNode({ node }: { node: any }) {
  return (
    <div className="pl-4 border-l-2 border-blue-200 mt-2">
      <div className="inline-flex items-center gap-3 rounded-xl border bg-white px-4 py-2.5 shadow-sm">
        <div className="h-8 w-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
          {node.name
            .split(" ")
            .slice(0, 2)
            .map((p: string) => p[0])
            .join("")}
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-900">{node.name}</p>
          <p className="text-xs text-slate-500">
            {node.title} · {node.department}
          </p>
        </div>
        <Badge variant="muted">{node.employeeCode}</Badge>
      </div>
      {node.children?.length > 0 && (
        <div className="ml-4 space-y-1">
          {node.children.map((child: any) => (
            <OrgNode key={child.id} node={child} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function OrganizationPage() {
  const { hasRole } = useAuth();
  const { toast } = useToast();
  const canEdit = hasRole("SUPER_ADMIN", "HR_ADMIN");
  const [tab, setTab] = useState("departments");
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState<any>(null);
  const [branches, setBranches] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [designations, setDesignations] = useState<any[]>([]);
  const [orgChart, setOrgChart] = useState<any[]>([]);
  const [modal, setModal] = useState<"branch" | "dept" | "desig" | null>(null);
  const [form, setForm] = useState<any>({});

  const load = async () => {
    setLoading(true);
    try {
      const [c, b, d, ds, oc] = await Promise.all([
        api.get("/organization/company"),
        api.get("/organization/branches"),
        api.get("/organization/departments"),
        api.get("/organization/designations"),
        api.get("/organization/org-chart"),
      ]);
      setCompany(c);
      setBranches(b);
      setDepartments(d);
      setDesignations(ds);
      setOrgChart(oc);
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (modal === "branch") await api.post("/organization/branches", form);
      if (modal === "dept") await api.post("/organization/departments", form);
      if (modal === "desig") await api.post("/organization/designations", form);
      toast("Saved successfully");
      setModal(null);
      setForm({});
      load();
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  const saveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.patch("/organization/company", company);
      toast("Company profile updated");
    } catch (err: any) {
      toast(err.message, "error");
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization Management"
        description="Company entity, branches, departments, designations & live reporting chart"
        actions={
          canEdit && (
            <>
              <Button size="sm" variant="outline" onClick={() => { setForm({}); setModal("branch"); }}>
                <Plus className="h-3.5 w-3.5" /> Add Branch
              </Button>
              <Button size="sm" variant="outline" onClick={() => { setForm({}); setModal("desig"); }}>
                <Plus className="h-3.5 w-3.5" /> Add Designation
              </Button>
              <Button size="sm" onClick={() => { setForm({}); setModal("dept"); }}>
                <Plus className="h-3.5 w-3.5" /> Add Department
              </Button>
            </>
          )
        }
      />

      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "departments", label: "Departments", count: departments.length },
          { id: "branches", label: "Branches", count: branches.length },
          { id: "designations", label: "Designations", count: designations.length },
          { id: "orgchart", label: "Org Chart" },
          { id: "company", label: "Company Profile" },
        ]}
      />

      {tab === "departments" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {departments.map((d) => (
            <Card key={d.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-blue-600" />
                    <CardTitle>{d.name}</CardTitle>
                  </div>
                  <Badge variant="info">{d.code}</Badge>
                </div>
                <CardDescription>{d.description || "Department unit"}</CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between text-xs text-slate-600">
                <span>{d._count?.employees || 0} employees</span>
                <span>{d._count?.requisitions || 0} requisitions</span>
                <span>{d.branch?.name || "Global"}</span>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === "branches" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Branch Name</th>
                  <th className="py-2.5 px-3">Location</th>
                  <th className="py-2.5 px-3">Employees</th>
                  <th className="py-2.5 px-3">Type</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {branches.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-mono text-xs">{b.code}</td>
                    <td className="py-3 px-3 font-medium flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" /> {b.name}
                    </td>
                    <td className="py-3 px-3 text-slate-600">
                      {b.city}, {b.state}
                    </td>
                    <td className="py-3 px-3">{b._count?.employees || 0}</td>
                    <td className="py-3 px-3">
                      <Badge variant={b.isHeadOffice ? "success" : "muted"}>
                        {b.isHeadOffice ? "Head Office" : "Branch"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "designations" && (
        <Card>
          <CardContent className="pt-5">
            <TableWrap>
              <thead>
                <tr className="border-b text-xs uppercase text-slate-500">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Title</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Level</th>
                  <th className="py-2.5 px-3">Employees</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {designations.map((ds) => (
                  <tr key={ds.id} className="hover:bg-slate-50">
                    <td className="py-3 px-3 font-mono text-xs">{ds.code}</td>
                    <td className="py-3 px-3 font-medium">{ds.title}</td>
                    <td className="py-3 px-3 text-slate-600">{ds.department?.name || "—"}</td>
                    <td className="py-3 px-3">L{ds.level}</td>
                    <td className="py-3 px-3">{ds._count?.employees || 0}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </CardContent>
        </Card>
      )}

      {tab === "orgchart" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GitFork className="h-4 w-4 text-blue-600" /> Reporting Hierarchy
            </CardTitle>
            <CardDescription>Auto-built from employee reporting manager links</CardDescription>
          </CardHeader>
          <CardContent>
            {orgChart.length === 0 ? (
              <EmptyState title="No reporting hierarchy yet" />
            ) : (
              orgChart.map((root) => <OrgNode key={root.id} node={root} />)
            )}
          </CardContent>
        </Card>
      )}

      {tab === "company" && company && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-blue-600" /> Legal Entity Configuration
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveCompany} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Company Name</Label>
                <Input
                  value={company.name || ""}
                  disabled={!canEdit}
                  onChange={(e) => setCompany({ ...company, name: e.target.value })}
                />
              </div>
              <div>
                <Label>Legal Name</Label>
                <Input
                  value={company.legalName || ""}
                  disabled={!canEdit}
                  onChange={(e) => setCompany({ ...company, legalName: e.target.value })}
                />
              </div>
              <div>
                <Label>Industry</Label>
                <Input
                  value={company.industry || ""}
                  disabled={!canEdit}
                  onChange={(e) => setCompany({ ...company, industry: e.target.value })}
                />
              </div>
              <div>
                <Label>CIN / Registration Number</Label>
                <Input
                  value={company.registrationNumber || ""}
                  disabled={!canEdit}
                  onChange={(e) => setCompany({ ...company, registrationNumber: e.target.value })}
                />
              </div>
              <div>
                <Label>GST Number</Label>
                <Input
                  value={company.gstNumber || ""}
                  disabled={!canEdit}
                  onChange={(e) => setCompany({ ...company, gstNumber: e.target.value })}
                />
              </div>
              <div>
                <Label>Company PAN</Label>
                <Input
                  value={company.panNumber || ""}
                  disabled={!canEdit}
                  onChange={(e) => setCompany({ ...company, panNumber: e.target.value })}
                />
              </div>
              <div>
                <Label>City</Label>
                <Input
                  value={company.city || ""}
                  disabled={!canEdit}
                  onChange={(e) => setCompany({ ...company, city: e.target.value })}
                />
              </div>
              <div>
                <Label>HR Email</Label>
                <Input
                  value={company.email || ""}
                  disabled={!canEdit}
                  onChange={(e) => setCompany({ ...company, email: e.target.value })}
                />
              </div>
              {canEdit && (
                <div className="md:col-span-2 flex justify-end">
                  <Button type="submit">Save Changes</Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      )}

      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={
          modal === "branch"
            ? "Add Branch"
            : modal === "dept"
              ? "Add Department"
              : "Add Designation"
        }
      >
        <form onSubmit={submitModal} className="space-y-4">
          {modal === "branch" && (
            <>
              <div>
                <Label>Branch Name</Label>
                <Input required onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Code</Label>
                  <Input required placeholder="MUM-01" onChange={(e) => setForm({ ...form, code: e.target.value })} />
                </div>
                <div>
                  <Label>City</Label>
                  <Input required onChange={(e) => setForm({ ...form, city: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>State</Label>
                <Input onChange={(e) => setForm({ ...form, state: e.target.value })} />
              </div>
            </>
          )}
          {modal === "dept" && (
            <>
              <div>
                <Label>Department Name</Label>
                <Input required onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Code</Label>
                  <Input required placeholder="MKT" onChange={(e) => setForm({ ...form, code: e.target.value })} />
                </div>
                <div>
                  <Label>Annual Budget (INR)</Label>
                  <Input type="number" onChange={(e) => setForm({ ...form, budgetCtc: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Description</Label>
                <Input onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            </>
          )}
          {modal === "desig" && (
            <>
              <div>
                <Label>Title</Label>
                <Input required onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Code</Label>
                  <Input required placeholder="SR-PM" onChange={(e) => setForm({ ...form, code: e.target.value })} />
                </div>
                <div>
                  <Label>Grade Level</Label>
                  <Input type="number" defaultValue={3} onChange={(e) => setForm({ ...form, level: e.target.value })} />
                </div>
              </div>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button type="submit">Create</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
