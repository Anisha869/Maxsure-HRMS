"use client";

import { useEffect, useState } from "react";
import { User, Mail, Phone, Building2, Shield, CalendarClock, Save } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { formatRoleLabel } from "@/types";
import { formatDate, formatDateTime, initials } from "@/lib/utils";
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
  PageHeader,
  StatusBadge,
} from "@/components/ui/primitives";

export default function MyAccountPage() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();
  const [me, setMe] = useState<any>(null);
  const [emp, setEmp] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    phone: "",
    personalEmail: "",
    location: "",
    bloodGroup: "",
  });

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const meData = await api.get("/auth/me");
        setMe(meData);
        if (meData.employeeId) {
          const empData = await api.get(`/employees/${meData.employeeId}`).catch(() => null);
          if (empData) {
            setEmp(empData);
            setForm({
              phone: empData.phone || meData.phone || "",
              personalEmail: empData.personalEmail || "",
              location: empData.location || "",
              bloodGroup: empData.bloodGroup || "",
            });
          }
        }
      } catch (err: any) {
        toast(err.message || "Failed to load account", "error");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const savePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me?.employeeId) return;
    setSaving(true);
    try {
      await api.patch(`/employees/${me.employeeId}`, form);
      await refreshUser();
      toast("Personal account details saved to PostgreSQL!");
    } catch (err: any) {
      toast(err.message || "Failed to save changes", "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !user) return <LoadingSpinner label="Loading your account..." />;

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="My Account"
        description="Your signed-in account details, role permissions, and editable personal information stored in PostgreSQL"
      />

      {/* Profile Hero Card */}
      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="h-16 w-16 rounded-2xl bg-blue-600 text-white text-xl font-bold flex items-center justify-center shadow">
            {initials(me?.fullName || user.fullName)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900">{me?.fullName || user.fullName}</h2>
              <StatusBadge status={me?.status || "ACTIVE"} />
            </div>
            <p className="text-sm text-slate-600 mt-0.5 flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5" /> {me?.email || user.email}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {(me?.roles || user.roles).map((r: string) => (
                <Badge key={r} variant="info">{formatRoleLabel(r)}</Badge>
              ))}
              {me?.employeeCode && <Badge variant="muted">{me.employeeCode}</Badge>}
              <Badge variant="success">Scope: {me?.dataScope || user.dataScope || "SELF"}</Badge>
            </div>
          </div>
        </div>
      </Card>

      {/* Account Summary Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Building2 className="h-4 w-4 text-blue-600" /> Organization Details
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex justify-between"><span className="text-slate-500">Company</span><span className="font-semibold text-slate-900">{me?.company?.name || "—"}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Company Code</span><span className="font-mono font-semibold">{me?.company?.code || "—"}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Department</span><span className="font-medium">{me?.departmentName || emp?.department?.name || "—"}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Designation</span><span className="font-medium">{me?.designationTitle || emp?.designation?.title || "—"}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Joined Date</span><span className="font-medium">{formatDate(emp?.joinDate)}</span></div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Shield className="h-4 w-4 text-emerald-600" /> Access &amp; Security
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex justify-between"><span className="text-slate-500">Account Status</span><StatusBadge status={me?.status || "ACTIVE"} /></div>
            <div className="flex justify-between"><span className="text-slate-500">Approval Authority</span><span className="font-semibold">Level {me?.approvalLevel ?? user.approvalLevel ?? 0}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Active Permissions</span><span className="font-semibold">{(me?.permissions || user.permissions).length} granted</span></div>
            <div className="flex justify-between items-center"><span className="text-slate-500 flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> Last Login</span><span className="font-medium">{formatDateTime(me?.lastLoginAt)}</span></div>
          </CardContent>
        </Card>
      </div>

      {/* Editable Personal Information */}
      {me?.employeeId && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <User className="h-4 w-4 text-blue-600" /> Personal Contact Information
            </CardTitle>
            <CardDescription>Changes are saved directly to your PostgreSQL employee profile.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={savePersonal} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Phone Number</Label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                  <Input
                    className="pl-9"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98450..."
                  />
                </div>
              </div>
              <div>
                <Label>Personal Email</Label>
                <Input
                  type="email"
                  value={form.personalEmail}
                  onChange={(e) => setForm({ ...form, personalEmail: e.target.value })}
                  placeholder="personal@email.com"
                />
              </div>
              <div>
                <Label>Location / City</Label>
                <Input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="Bengaluru"
                />
              </div>
              <div>
                <Label>Blood Group</Label>
                <Input
                  value={form.bloodGroup}
                  onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                  placeholder="O+"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
