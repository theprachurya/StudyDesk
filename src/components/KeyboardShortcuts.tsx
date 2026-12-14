"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/comic/Panel";

interface SearchNotebookItem {
  _id: string;
  title: string;
  subjects?: string[];
}

const QUICK_ROUTES = [
  { label: "Today Command Center", href: "/today", tag: "DASHBOARD" },
  { label: "Daily SM-2 Review Queue", href: "/review", tag: "RECALL" },
  { label: "Assignments & Deadlines", href: "/assignments", tag: "TASKS" },
  { label: "Grades & GPA Predictor", href: "/grades", tag: "GPA" },
  { label: "Study Plans Library", href: "/notebooks", tag: "PLANS" },
  { label: "Deep Focus Timer", href: "/pomodoro", tag: "FOCUS" },
  { label: "Mind Maps", href: "/mindmap", tag: "GRAPH" },
  { label: "Analytics & Streaks", href: "/streaks", tag: "STATS" },
  { label: "Config & Gemini API Key", href: "/settings", tag: "CONFIG" },
];

export function KeyboardShortcuts() {
  const router = useRouter();
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [notebooks, setNotebooks] = useState<SearchNotebookItem[]>([]);
  const [loadingSearch, setLoadingSearch] = useState(false);

  useEffect(() => {
    if (!isSearchOpen) return;
    let ignore = false;
    async function load() {
      setLoadingSearch(true);
      try {
        const res = await fetch("/api/notebooks");
        if (res.ok && !ignore) {
          const data = (await res.json()) as { notebooks?: SearchNotebookItem[] };
          setNotebooks(data.notebooks || []);
        }
      } catch {
        // Silently degrade if offline
      } finally {
        if (!ignore) setLoadingSearch(false);
      }
    }
    void load();
    return () => {
      ignore = true;
    };
  }, [isSearchOpen]);

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.isContentEditable);

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsHelpOpen(false);
        setIsSearchOpen((prev) => !prev);
        return;
      }

      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        setIsSearchOpen(false);
        setIsHelpOpen((prev) => !prev);
        return;
      }

      if (
        e.code === "Space" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isTypingTarget(e.target) &&
        !(e.target instanceof HTMLButtonElement) &&
        !(e.target instanceof HTMLAnchorElement)
      ) {
        if (window.location.pathname.startsWith("/pomodoro")) {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("inkquest:toggle-timer"));
        }
        return;
      }

      if (e.key === "Escape") {
        if (isHelpOpen) setIsHelpOpen(false);
        if (isSearchOpen) setIsSearchOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isHelpOpen, isSearchOpen]);

  const shortcuts = [
    { key: "?", description: "Toggle this cheat sheet" },
    { key: "Esc", description: "Close modals & drawers" },
    { key: "Cmd / Ctrl + K", description: "Quick Jump Plans & Tools" },
    { key: "Cmd / Ctrl + Enter", description: "Send AI Mentor Message" },
    { key: "Space", description: "Play/Pause Focus Timer or Flip Flashcard" },
  ];

  const q = query.trim().toLowerCase();
  const filteredNotebooks = notebooks.filter((nb) => {
    if (!q) return true;
    const inTitle = nb.title.toLowerCase().includes(q);
    const inSubs = (nb.subjects || []).some((s) => s.toLowerCase().includes(q));
    return inTitle || inSubs;
  });

  const filteredRoutes = QUICK_ROUTES.filter(
    (r) => !q || r.label.toLowerCase().includes(q) || r.tag.toLowerCase().includes(q),
  );

  return (
    <>
      {isSearchOpen && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/80 backdrop-blur-sm p-4 pt-20">
          <Panel color="var(--paper)" className="max-w-xl w-full relative z-[100] shadow-[12px_12px_0px_0px_var(--ink)]">
            <div className="flex items-center justify-between border-b-4 border-black-border pb-3 mb-4">
              <h2 className="font-display-xl text-2xl uppercase -skew-x-2 text-primary">
                Quick Jump
              </h2>
              <button
                onClick={() => setIsSearchOpen(false)}
                className="font-label-mono text-xs border-2 border-black-border px-2 py-1 bg-surface-container uppercase font-bold"
              >
                Esc
              </button>
            </div>
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to a study plan, tool, or subject..."
              className="w-full border-4 border-black-border p-3 font-body-md font-bold bg-surface outline-none focus:border-primary mb-4"
            />
            <div className="max-h-80 overflow-y-auto space-y-2">
              {loadingSearch && (
                <div className="font-label-mono text-sm py-2 text-center">Loading study plans...</div>
              )}
              {filteredNotebooks.map((nb) => (
                <button
                  key={nb._id}
                  type="button"
                  onClick={() => {
                    setIsSearchOpen(false);
                    router.push(`/notebooks/${nb._id}`);
                  }}
                  className="w-full text-left p-3 border-2 border-black-border bg-surface hover:bg-zap hover:text-[#141414] transition-colors flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-headline-md text-base uppercase">{nb.title}</div>
                    <div className="font-label-mono text-xs text-on-surface-variant">
                      {(nb.subjects || []).join(" · ")}
                    </div>
                  </div>
                  <span className="font-label-mono text-xs bg-ink text-background px-2 py-1">PLAN →</span>
                </button>
              ))}
              {filteredRoutes.map((rt) => (
                <button
                  key={rt.href}
                  type="button"
                  onClick={() => {
                    setIsSearchOpen(false);
                    router.push(rt.href);
                  }}
                  className="w-full text-left p-2.5 border-2 border-black-border bg-surface-container hover:bg-zap hover:text-[#141414] transition-colors flex items-center justify-between gap-2"
                >
                  <span className="font-headline-md text-sm uppercase">{rt.label}</span>
                  <span className="font-label-mono text-xs border border-black-border px-2 py-0.5">{rt.tag}</span>
                </button>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {isHelpOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <Panel color="var(--paper)" className="max-w-lg w-full relative z-[100] shadow-[12px_12px_0px_0px_var(--ink)]">
            <button
              onClick={() => setIsHelpOpen(false)}
              className="absolute -top-4 -right-4 w-10 h-10 bg-pow text-white border-4 border-black-border rounded-full flex items-center justify-center font-bold text-xl hover:scale-110 transition-transform z-10"
            >
              X
            </button>

            <h2 className="font-display-xl text-3xl mb-6 uppercase -skew-x-2 text-primary border-b-4 border-black-border pb-2">
              InkQuest Power Guide
            </h2>

            <div className="flex flex-col gap-4">
              {shortcuts.map((shortcut, idx) => (
                <div key={idx} className="flex justify-between items-center border-b-2 border-dashed border-black-border pb-2 last:border-0">
                  <span className="font-body-lg font-bold">{shortcut.description}</span>
                  <span className="font-label-mono text-sm bg-surface-variant text-on-surface-variant border-2 border-black-border px-2 py-1 -skew-x-2 font-bold">
                    {shortcut.key}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}
