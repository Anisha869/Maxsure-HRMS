"use client";

import { useState } from "react";
import { Sparkles, Send, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { useToast } from "@/components/ui/toast";
import { Badge, Button, Card, Input, PageHeader } from "@/components/ui/primitives";

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
}

const SUGGESTIONS = [
  "What are our leave policies?",
  "Explain PF, ESI and TDS payroll rules",
  "How many open positions do we have?",
  "Show company security & POSH policies",
  "Recommend training courses",
];

export default function AssistantPage() {
  const { toast } = useToast();
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content:
        "Hello! I am your advisory AI HR Assistant. Ask me about live headcount, leave quotas, Indian statutory payroll rules (EPF/ESI/PT/TDS), open roles, induction policies, or learning courses.",
      sources: ["HR Knowledge Base"],
    },
  ]);

  const send = async (text?: string) => {
    const q = (text ?? question).trim();
    if (!q) return;
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setQuestion("");
    setSending(true);
    try {
      const res = await api.post("/ai/assistant", { question: q });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.answer, sources: res.sources },
      ]);
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <PageHeader
        title="AI HR Assistant"
        description="Context-aware HR policy & live workforce Q&A assistant"
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>
          <strong>Governance Notice:</strong> This AI assistant only provides informational support and never makes hiring, promotion, compensation, or termination decisions.
        </span>
      </div>

      <Card className="flex flex-col h-[520px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 space-y-4 scrollbar-thin">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line ${
                  m.role === "user"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-900 border border-slate-200"
                }`}
              >
                {m.role === "assistant" && (
                  <p className="text-[11px] font-semibold text-blue-700 flex items-center gap-1 mb-1">
                    <Sparkles className="h-3 w-3" /> NexusHRMS Assistant
                  </p>
                )}
                <p className="leading-relaxed">{m.content}</p>
                {m.sources && m.sources.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {m.sources.map((s) => (
                      <Badge key={s} variant="info">{s}</Badge>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t p-3 bg-slate-50 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                className="text-[11px] rounded-full border bg-white px-3 py-1 text-slate-600 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors"
              >
                {s}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex gap-2"
          >
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about leave policies, EPF/ESI rules, open jobs, or headcount..."
            />
            <Button type="submit" disabled={sending}>
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
