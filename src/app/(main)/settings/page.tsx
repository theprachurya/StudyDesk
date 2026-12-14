"use client";

import { useState, useRef, useEffect } from "react";
import { useTheme } from "next-themes";
import { Panel } from "@/components/comic/Panel";

interface AiConfigState {
  hasPersonalKey: boolean;
  geminiKeyMasked: string;
  serverGeminiConfigured: boolean;
  activeSource: "personal" | "server" | "offline";
  dailyAiUsage: number;
  dailyAiLimit: number;
}

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("/avatars/default-avatar.svg");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(90);

  const [aiInfo, setAiInfo] = useState<AiConfigState | null>(null);
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [aiFeedback, setAiFeedback] = useState("");
  const [profileFeedback, setProfileFeedback] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingKey, setTestingKey] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchSettings = async () => {
    try {
      const res = await fetch("/api/settings");
      if (res.ok) {
        const data = (await res.json()) as {
          name?: string;
          email?: string;
          bio?: string;
          avatarUrl?: string;
          dailyGoalMinutes?: number;
          ai?: AiConfigState;
        };
        if (data.name !== undefined) setName(data.name);
        if (data.email !== undefined) setEmail(data.email);
        if (data.bio !== undefined) setBio(data.bio);
        if (data.avatarUrl) setAvatarUrl(data.avatarUrl);
        if (data.dailyGoalMinutes) setDailyGoalMinutes(data.dailyGoalMinutes);
        if (data.ai) setAiInfo(data.ai);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchSettings();
  }, []);

  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      const nextUrl = URL.createObjectURL(file);
      objectUrlRef.current = nextUrl;
      setAvatarFile(file);
      setAvatarUrl(nextUrl);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setProfileFeedback("");
    try {
      const formData = new FormData();
      formData.append("name", name);
      formData.append("bio", bio);
      formData.append("dailyGoalMinutes", String(dailyGoalMinutes));
      if (avatarFile) formData.append("avatar", avatarFile);

      const res = await fetch("/api/settings", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { avatarUrl?: string; error?: string };
      if (res.ok) {
        if (data.avatarUrl) setAvatarUrl(data.avatarUrl);
        setAvatarFile(null);
        setProfileFeedback("Student profile & daily goal saved cleanly!");
      } else {
        setProfileFeedback(data.error || "Failed to save profile.");
      }
    } catch {
      setProfileFeedback("Network error saving profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiFeedback("");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_ai_key", geminiApiKey: geminiKeyInput }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      setGeminiKeyInput("");
      setAiFeedback("Personal Gemini API key saved! AI Tutor, Plan Generator, Flashcards & Quizzes now use your key.");
      await fetchSettings();
    } else {
      setAiFeedback(data.error || "Unable to save key.");
    }
  };

  const handleClearGeminiKey = async () => {
    setAiFeedback("");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clear_ai_key" }),
    });
    if (res.ok) {
      setAiFeedback("Personal key removed.");
      await fetchSettings();
    }
  };

  const handleTestGemini = async () => {
    setTestingKey(true);
    setAiFeedback("");
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_gemini",
          geminiApiKey: geminiKeyInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; model?: string; error?: string };
      if (res.ok && data.ok) {
        setAiFeedback(`Gemini connection verified cleanly (model: ${data.model})!`);
      } else {
        setAiFeedback(`Connection failed: ${data.error || "Invalid or missing API key"}`);
      }
    } finally {
      setTestingKey(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center font-headline-md animate-pulse">Loading Config...</div>;
  }

  return (
    <div className="max-w-4xl mx-auto py-6 px-4 space-y-8">
      <div>
        <h1 className="font-display-xl text-4xl text-primary -skew-x-4 uppercase tracking-tighter">
          Configuration
        </h1>
        <p className="font-body-md text-on-surface-variant">
          Customize your student profile, study goals, theme, and optional Google Gemini API key.
        </p>
      </div>

      {/* Student Profile */}
      <Panel color="var(--paper)" className="p-6">
        <h2 className="font-headline-lg text-2xl uppercase text-on-surface mb-6 border-b-4 border-black-border pb-2">
          Student Profile &amp; Goal
        </h2>
        <form onSubmit={handleSaveProfile} className="space-y-6">
          <div className="flex flex-col md:flex-row gap-8 items-start">
            <div className="flex flex-col items-center gap-3">
              <div
                className="w-28 h-28 border-4 border-black-border bg-surface-container-high rounded-full overflow-hidden flex items-center justify-center cursor-pointer hover:opacity-80 transition-opacity relative group"
                onClick={() => fileInputRef.current?.click()}
              >
                <img src={avatarUrl} alt="Student Avatar" className="w-full h-full object-cover" />
              </div>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleAvatarChange}
                accept="image/*"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="font-label-mono text-xs uppercase font-bold text-primary hover:underline"
              >
                Upload Photo (&le;200 KB)
              </button>
            </div>

            <div className="flex-1 space-y-4 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-label-mono font-bold uppercase text-on-surface-variant">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full border-4 border-black-border p-2.5 text-base font-bold bg-surface"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-label-mono font-bold uppercase text-on-surface-variant">
                    Daily Study Goal (Mins)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={600}
                    step={15}
                    value={dailyGoalMinutes}
                    onChange={(e) => setDailyGoalMinutes(Number(e.target.value) || 90)}
                    className="w-full border-4 border-black-border p-2.5 text-base font-bold bg-surface"
                  />
                </div>
              </div>

              {email && (
                <div className="font-label-mono text-xs text-on-surface-variant">
                  Account Email: <strong>{email}</strong>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-label-mono font-bold uppercase text-on-surface-variant">
                  Major / Student Bio
                </label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={2}
                  className="w-full border-4 border-black-border p-2.5 text-base font-bold bg-surface"
                />
              </div>
            </div>
          </div>

          {profileFeedback && (
            <div className="border-2 border-black-border bg-streak/25 p-2.5 font-label-mono text-xs font-bold uppercase">
              {profileFeedback}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="bg-primary text-white font-headline-md text-lg py-2.5 px-7 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2 disabled:opacity-50"
            >
              {saving ? "SAVING..." : "SAVE PROFILE"}
            </button>
          </div>
        </form>
      </Panel>

      {/* Appearance */}
      <Panel color="var(--paper)" className="p-6">
        <h2 className="font-headline-lg text-2xl uppercase text-on-surface mb-4 border-b-4 border-black-border pb-2">
          Appearance Theme
        </h2>
        <div className="flex flex-wrap gap-4">
          {[
            { id: "light", label: "Light Paper" },
            { id: "dark", label: "Midnight Ink (Dark)" },
            { id: "system", label: "System Auto" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTheme(t.id)}
              className={`flex-1 min-w-[140px] py-3 border-4 border-black-border font-headline-md uppercase text-base transition-transform -skew-x-2 ${
                theme === t.id
                  ? "bg-primary text-white scale-105 brutal-shadow"
                  : "bg-surface text-on-surface hover:bg-surface-variant"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Panel>

      {/* Gemini AI Integration (Server + BYOK) */}
      <Panel color="var(--paper)" className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-4 border-black-border pb-2">
          <h2 className="font-headline-lg text-2xl uppercase text-on-surface">
            Gemini AI Integration
          </h2>
          <span
            className={`font-label-mono text-xs font-bold uppercase px-2.5 py-1 border-2 border-black-border ${
              aiInfo?.activeSource === "offline"
                ? "bg-zap text-[#141414]"
                : "bg-streak text-[#141414]"
            }`}
          >
            Active Mode: {aiInfo?.activeSource || "offline"}
          </span>
        </div>

        <p className="font-body-md text-sm text-on-surface-variant">
          InkQuest works 100% offline with grounded deterministic planners, quizzes, and flashcards. To enable live generative Gemini replies, either configure <code>GEMINI_API_KEY</code> on the server or save your own personal Google AI Studio key below.
        </p>

        {aiInfo && (
          <div className="font-label-mono text-xs bg-surface border-2 border-black-border p-3 space-y-1">
            <div>
              Server Key: <strong>{aiInfo.serverGeminiConfigured ? "Configured" : "Not Set"}</strong>
              {aiInfo.serverGeminiConfigured && (
                <span>
                  {" "}
                  · Shared Quota Today: {aiInfo.dailyAiUsage} / {aiInfo.dailyAiLimit} calls
                </span>
              )}
            </div>
            <div>
              Personal Key:{" "}
              <strong>{aiInfo.hasPersonalKey ? `Saved (${aiInfo.geminiKeyMasked})` : "None"}</strong>
            </div>
          </div>
        )}

        <form onSubmit={handleSaveGeminiKey} className="space-y-3">
          <label className="block text-xs font-label-mono font-bold uppercase text-on-surface-variant">
            Personal Google Gemini API Key (BYOK — Stored Server-Side for Your Account)
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              value={geminiKeyInput}
              onChange={(e) => setGeminiKeyInput(e.target.value)}
              placeholder="Paste AIza... key to save or test"
              className="flex-1 min-w-[220px] border-4 border-black-border p-2.5 bg-surface font-mono text-sm"
            />
            <button
              type="submit"
              disabled={!geminiKeyInput.trim()}
              className="bg-secondary text-white font-label-mono text-xs uppercase font-bold px-4 py-2.5 border-4 border-black-border disabled:opacity-50"
            >
              Save Key
            </button>
            <button
              type="button"
              onClick={() => void handleTestGemini()}
              disabled={testingKey}
              className="bg-zap text-[#141414] font-label-mono text-xs uppercase font-bold px-4 py-2.5 border-4 border-black-border"
            >
              {testingKey ? "Testing..." : "Test Connection"}
            </button>
            {aiInfo?.hasPersonalKey && (
              <button
                type="button"
                onClick={() => void handleClearGeminiKey()}
                className="bg-error text-white font-label-mono text-xs uppercase font-bold px-4 py-2.5 border-4 border-black-border"
              >
                Remove Key
              </button>
            )}
          </div>
        </form>

        {aiFeedback && (
          <div className="border-2 border-black-border bg-surface-container p-3 font-label-mono text-xs font-bold">
            {aiFeedback}
          </div>
        )}
      </Panel>
    </div>
  );
}
