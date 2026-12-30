"use client";

import { useEffect, useState } from "react";
import {
  Lock,
  Mail,
  ArrowRight,
  User,
  Phone,
  Building2,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { DEMO_ACCOUNTS, formatRoleLabel } from "@/types";
import { Button, Card, Input, Label, Select } from "@/components/ui/primitives";

const RECENT_ACCOUNTS_KEY = "nexushrms_recent_accounts";

interface SavedAccountMeta {
  email: string;
  fullName: string;
  role: string;
  company?: string;
  status?: string;
}

function loadSavedAccounts(): SavedAccountMeta[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENT_ACCOUNTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function rememberAccount(acc: SavedAccountMeta) {
  if (typeof window === "undefined") return;
  const list = loadSavedAccounts().filter(
    (a) => a.email.toLowerCase() !== acc.email.toLowerCase(),
  );
  const next = [acc, ...list].slice(0, 8);
  localStorage.setItem(RECENT_ACCOUNTS_KEY, JSON.stringify(next));
}

export default function LoginPage() {
  const { login, register } = useAuth();
  const { toast } = useToast();
  const [mode, setMode] = useState<"login" | "signup">("login");

  // Shared fields
  const [email, setEmail] = useState("hr@nexushrms.in");
  const [password, setPassword] = useState("Hrms@2026!");
  const [submitting, setSubmitting] = useState(false);

  // Signup-specific fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [createNewCompany, setCreateNewCompany] = useState(false);
  const [companyCode, setCompanyCode] = useState("APEXNOVA");
  const [companyName, setCompanyName] = useState("");
  const [industry, setIndustry] = useState("");
  const [pendingMsg, setPendingMsg] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState("EMPLOYEE");
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountMeta[]>([]);
  const [availableRoles, setAvailableRoles] = useState<
    Array<{ code: string; name: string; description?: string }>
  >(
    DEMO_ACCOUNTS.map((a) => ({
      code: a.role,
      name: a.label,
      description: a.desc,
    })),
  );

  useEffect(() => {
    setSavedAccounts(loadSavedAccounts());
    api
      .get("/auth/signup-roles")
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) setAvailableRoles(list);
      })
      .catch(() => {});
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(email, password);
      toast("Signed in successfully");
    } catch (err: any) {
      toast(err.message || "Invalid credentials", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      toast("Password must be at least 8 characters", "error");
      return;
    }
    if (password !== confirmPassword) {
      toast("Passwords do not match", "error");
      return;
    }
    if (createNewCompany && !companyName.trim()) {
      toast("Please enter your company name", "error");
      return;
    }

    setSubmitting(true);
    try {
      const result = await register({
        fullName,
        email,
        password,
        phone: phone || undefined,
        createNewCompany,
        companyCode: createNewCompany ? undefined : companyCode || "APEXNOVA",
        companyName: createNewCompany ? companyName : undefined,
        industry: createNewCompany ? industry || undefined : undefined,
        roleCode: createNewCompany ? "SUPER_ADMIN" : selectedRole,
      });
      rememberAccount({
        email: email.trim().toLowerCase(),
        fullName: fullName.trim() || email.split("@")[0],
        role: createNewCompany ? "SUPER_ADMIN" : selectedRole,
        company: createNewCompany ? companyName.trim() : companyCode.trim().toUpperCase() || "APEXNOVA",
        status: result?.pendingApproval ? "PENDING" : "ACTIVE",
      });
      setSavedAccounts(loadSavedAccounts());
      if (result?.pendingApproval) {
        setPendingMsg(
          result.message ||
            "Your account request has been sent to Super Admin / HR Admin for approval.",
        );
        toast("Request submitted! Waiting for Super Admin / HR approval.", "info");
        setPassword("");
        setConfirmPassword("");
      } else {
        toast("Company & Super Admin account created in PostgreSQL!");
      }
    } catch (err: any) {
      toast(err.message || "Registration failed", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (next: "login" | "signup") => {
    setMode(next);
    if (next === "signup") {
      setEmail("");
      setPassword("");
      setConfirmPassword("");
    } else {
      setEmail("hr@nexushrms.in");
      setPassword("Hrms@2026!");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row-reverse">
      {/* Right Auth Card */}
      <div className="lg:w-[40%] flex items-center justify-center p-6 lg:p-8">
        <div className="w-full max-w-md">
          <div className="flex items-center gap-3 mb-5">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-indigo-900 to-purple-600 text-white flex items-center justify-center shadow-lg font-bold text-lg">
              M
            </div>
            <div>
              <p className="text-xl font-bold tracking-tight text-slate-900 leading-none">
                Maxsure <span className="text-purple-700">HRMS</span>
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Smarter HR. Happier Workplace.</p>
            </div>
          </div>

          <Card className="p-7 shadow-xl border-slate-200/90 bg-white">
            {/* Mode Toggle */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 mb-5">
              <button
                type="button"
                onClick={() => switchMode("login")}
                className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                  mode === "login"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Sign In (Login)
              </button>
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                  mode === "signup"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Create Account (Sign Up)
              </button>
            </div>

            {mode === "login" ? (
              <>
                <h2 className="text-xl font-bold text-slate-900">Sign in to Maxsure HRMS</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Use your registered credentials or pick a demo role below.
                </p>

                <form onSubmit={handleLogin} className="space-y-4 mt-5">
                  <div>
                    <Label htmlFor="email">Work Email</Label>
                    <div className="relative">
                      <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                      <Input
                        id="email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="pl-9"
                        placeholder="you@company.com"
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="password">Password</Label>
                    <div className="relative">
                      <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                      <Input
                        id="password"
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="pl-9"
                        placeholder="••••••••"
                      />
                    </div>
                  </div>

                  <Button type="submit" className="w-full h-10" disabled={submitting}>
                    {submitting ? "Signing in..." : "Sign in"}
                    {!submitting && <ArrowRight className="h-4 w-4" />}
                  </Button>
                </form>

                {savedAccounts.length > 0 && (
                  <div className="mt-5 pt-4 border-t border-slate-100">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 mb-2">
                      Your Created &amp; Previously Signed-In Accounts
                    </p>
                    <div className="space-y-1.5">
                      {savedAccounts.map((acc) => (
                        <button
                          key={acc.email}
                          type="button"
                          onClick={() => {
                            setEmail(acc.email);
                            setPassword("");
                          }}
                          className={`w-full text-left rounded-lg border px-3 py-2 flex items-center justify-between gap-2 transition-all ${
                            email === acc.email
                              ? "border-emerald-500 bg-emerald-50 text-emerald-950"
                              : "border-slate-200 hover:bg-slate-50 text-slate-700"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{acc.fullName}</p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {acc.email} · {formatRoleLabel(acc.role)}
                              {acc.company ? ` · ${acc.company}` : ""}
                            </p>
                          </div>
                          <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                            {acc.status || "SAVED"}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-5 pt-4 border-t border-slate-100">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Quick-Fill Demo Role (Password: Hrms@2026!)
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <button
                        key={acc.role}
                        type="button"
                        onClick={() => {
                          setEmail(acc.email);
                          setPassword("Hrms@2026!");
                        }}
                        className={`text-left rounded-lg border px-2.5 py-2 transition-all ${
                          email === acc.email
                            ? "border-blue-500 bg-blue-50 text-blue-900"
                            : "border-slate-200 hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <p className="text-xs font-semibold leading-none">{acc.label}</p>
                        <p className="text-[10px] text-slate-500 mt-1 truncate">{acc.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-xl font-bold text-slate-900">Create your account</h2>
                <p className="text-xs text-slate-500 mt-1">
                  All signups are saved in PostgreSQL. Joining an existing company requires Super Admin or HR Admin approval before login.
                </p>

                {pendingMsg && (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 leading-relaxed">
                    <p className="font-semibold mb-0.5">Approval Pending</p>
                    <p>{pendingMsg}</p>
                  </div>
                )}

                <form onSubmit={handleSignup} className="space-y-3.5 mt-4">
                  <div>
                    <Label htmlFor="fullName">Full Name</Label>
                    <div className="relative">
                      <User className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                      <Input
                        id="fullName"
                        required
                        minLength={2}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="pl-9"
                        placeholder="e.g. Rahul Verma"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="signup-email">Email</Label>
                      <div className="relative">
                        <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                        <Input
                          id="signup-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="pl-9"
                          placeholder="you@company.com"
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="phone">Phone (optional)</Label>
                      <div className="relative">
                        <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                        <Input
                          id="phone"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="pl-9"
                          placeholder="+91 98450..."
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="signup-password">Password (min 8 chars)</Label>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                        <Input
                          id="signup-password"
                          type="password"
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="pl-9"
                          placeholder="••••••••"
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="confirm-password">Confirm Password</Label>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                        <Input
                          id="confirm-password"
                          type="password"
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="pl-9"
                          placeholder="••••••••"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createNewCompany}
                        onChange={(e) => setCreateNewCompany(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      Create a new company workspace (makes you Super Admin)
                    </label>

                    {createNewCompany ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <Label htmlFor="companyName">Company Name</Label>
                          <div className="relative">
                            <Building2 className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                            <Input
                              id="companyName"
                              required
                              value={companyName}
                              onChange={(e) => setCompanyName(e.target.value)}
                              className="pl-9 bg-white"
                              placeholder="Acme Pvt Ltd"
                            />
                          </div>
                        </div>
                        <div>
                          <Label htmlFor="industry">Industry</Label>
                          <Input
                            id="industry"
                            value={industry}
                            onChange={(e) => setIndustry(e.target.value)}
                            className="bg-white"
                            placeholder="IT / SaaS"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div>
                          <Label htmlFor="roleCode">Select User Role</Label>
                          <Select
                            id="roleCode"
                            value={selectedRole}
                            onChange={(e) => setSelectedRole(e.target.value)}
                            className="bg-white"
                          >
                            {availableRoles.map((r) => (
                              <option key={r.code} value={r.code}>
                                {r.name}
                              </option>
                            ))}
                          </Select>
                          {availableRoles.find((r) => r.code === selectedRole)?.description && (
                            <p className="text-[11px] text-slate-500 mt-1">
                              {availableRoles.find((r) => r.code === selectedRole)?.description}
                            </p>
                          )}
                        </div>
                        <div>
                          <Label htmlFor="companyCode">Company Code</Label>
                          <Input
                            id="companyCode"
                            value={companyCode}
                            onChange={(e) => setCompanyCode(e.target.value.toUpperCase())}
                            className="bg-white font-mono text-xs"
                            placeholder="APEXNOVA"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <Button type="submit" className="w-full h-10" disabled={submitting}>
                    {submitting
                      ? "Creating account..."
                      : createNewCompany
                        ? "Create Company & Sign In"
                        : "Submit Account Request"}
                    {!submitting && <ArrowRight className="h-4 w-4" />}
                  </Button>
                </form>
              </>
            )}
          </Card>
        </div>
      </div>

      {/* Left Image Panel — Full-Bleed Edge-to-Edge Image */}
      <div className="lg:w-[60%] lg:sticky lg:top-0 lg:h-screen min-h-[300px] p-0 overflow-hidden">
        <img
          src="/maxsure-hrms-hero.jpg?v=2"
          alt="Maxsure HRMS — Smarter HR. Happier Workplace."
          className="w-full h-full object-fill block"
        />
      </div>
    </div>
  );
}
