"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Panel } from "@/components/comic/Panel";

const Markmap = dynamic(
  () => import("@/components/Markmap").then((mod) => mod.Markmap),
  {
    ssr: false,
    loading: () => (
      <div className="absolute inset-0 flex items-center justify-center font-display-xl text-3xl animate-pulse -skew-x-2 text-primary">
        Summoning Topics...
      </div>
    ),
  }
);

interface NotebookOption {
  _id: string;
  title: string;
  subjects?: string[];
}

export default function MindMapPage() {
  const [notebooks, setNotebooks] = useState<NotebookOption[]>([]);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>("");
  const [markdown, setMarkdown] = useState<string>("");
  const [topics, setTopics] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [canonicalName, setCanonicalName] = useState("");
  const [merging, setMerging] = useState(false);
  const [mergeError, setMergeError] = useState("");

  // Fetch all user notebooks
  useEffect(() => {
    async function loadNotebooks() {
      try {
        const res = await fetch("/api/notebooks");
        if (res.ok) {
          const data = await res.json();
          const list = data.notebooks || [];
          setNotebooks(list);
          if (list.length > 0) {
            setSelectedNotebookId(list[0]._id);
          }
        }
      } catch (err) {
        console.error("Failed to load notebooks:", err);
      } finally {
        setLoading(false);
      }
    }
    loadNotebooks();
  }, []);

  // Fetch mindmap and topics when selectedNotebookId changes
  useEffect(() => {
    if (!selectedNotebookId) return;
    let ignore = false;

    async function loadMindmap() {
      setGenerating(true);
      try {
        const res = await fetch(`/api/notebooks/${selectedNotebookId}/topics`);
        if (res.ok && !ignore) {
          const data = await res.json();
          setMarkdown(data.markdown || "# Mind Map\n\n## Core Concepts\n- Topic 1");
          setTopics(data.topics || []);
        }
      } catch (err) {
        console.error("Failed to fetch topics:", err);
      } finally {
        if (!ignore) setGenerating(false);
      }
    }

    void loadMindmap();
    return () => {
      ignore = true;
    };
  }, [selectedNotebookId]);

  const handleDownloadMarkdown = () => {
    if (!markdown) return;
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "inkquest-mindmap.md";
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const handleMergeTopics = async () => {
    if (selectedTopics.length < 2 || !canonicalName.trim()) return;
    setMerging(true);
    setMergeError("");
    try {
      const res = await fetch(`/api/notebooks/${selectedNotebookId}/topics`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceTopics: selectedTopics,
          targetTopic: canonicalName.trim(),
        }),
      });

      if (res.ok) {
        setShowMergeModal(false);
        setSelectedTopics([]);
        setCanonicalName("");
        // Reload mindmap
        const refreshRes = await fetch(`/api/notebooks/${selectedNotebookId}/topics`);
        if (refreshRes.ok) {
          const data = await refreshRes.json();
          setMarkdown(data.markdown);
          setTopics(data.topics || []);
        }
      } else {
        const errData = await res.json();
        setMergeError(errData.error || "Failed to merge topics");
      }
    } catch (err) {
      console.error(err);
      setMergeError("Network error while merging topics");
    } finally {
      setMerging(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-100px)]">
        <Panel color="var(--paper)" className="text-center py-12 px-8">
          <h2 className="font-headline-lg text-2xl uppercase animate-pulse">Loading Mind Map...</h2>
        </Panel>
      </div>
    );
  }

  if (notebooks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[calc(100vh-100px)] p-8">
        <Panel color="var(--paper)" className="text-center py-16 px-8 max-w-lg brutal-shadow border-4 border-black-border">
          <h2 className="font-display-xl text-3xl text-primary -skew-x-2 uppercase mb-4">No Mind Map Found</h2>
          <p className="font-body-md text-lg mb-8 font-bold text-on-surface-variant">
            Create a notebook first to generate interactive AI Mind Maps!
          </p>
          <Link href="/notebooks/new">
            <button className="bg-pow text-white font-headline-md py-3 px-6 border-4 border-black-border brutal-shadow sticker-hover uppercase -skew-x-2">
              Create First Quest
            </button>
          </Link>
        </Panel>
      </div>
    );
  }

  return (
    <div className="flex-grow relative h-[calc(100vh-140px)] min-h-[580px] overflow-hidden w-full border-4 border-black-border shadow-[8px_8px_0px_0px_var(--ink)] bg-surface halftone-bg flex flex-col">
      {/* Header Actions */}
      <div className="relative z-20 flex flex-wrap items-center gap-3 p-4 border-b-4 border-black-border bg-surface-container shrink-0">
        <div className="bg-pow text-white font-headline-md px-4 py-2 border-4 border-black-border brutal-shadow -skew-x-2">
          Knowledge Map
        </div>

        {/* Notebook Selector */}
        <select
          value={selectedNotebookId}
          onChange={(e) => setSelectedNotebookId(e.target.value)}
          className="bg-zap text-[#141414] font-label-mono font-bold px-3 py-2 border-4 border-black-border brutal-shadow outline-none cursor-pointer -skew-x-2"
        >
          {notebooks.map((nb) => (
            <option key={nb._id} value={nb._id}>
              {nb.title}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => {
            setSelectedTopics([]);
            setCanonicalName("");
            setShowMergeModal(true);
          }}
          className="sticker-hover bg-background text-on-background font-label-mono px-4 py-2 border-4 border-black-border brutal-shadow"
        >
          Merge/Split Topics
        </button>

        <button
          type="button"
          onClick={handleDownloadMarkdown}
          disabled={!markdown}
          className="bg-secondary text-white font-label-mono text-xs uppercase font-bold px-3.5 py-2 border-4 border-black-border brutal-shadow"
        >
          Export .MD
        </button>
      </div>

      {/* Markmap Container */}
      <div className="flex-1 w-full min-h-[460px] cursor-grab active:cursor-grabbing p-4 relative">
        {generating ? (
          <div className="absolute inset-0 flex items-center justify-center font-display-xl text-2xl animate-pulse text-primary bg-surface/80">
            Inking dynamic mind map...
          </div>
        ) : (
          <Markmap markdown={markdown} />
        )}
      </div>

      {/* Manual Topic Merge/Split Modal */}
      {showMergeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <Panel color="var(--paper)" className="max-w-xl w-full relative z-50 shadow-[12px_12px_0px_0px_#141414] border-4 border-black-border">
            <button
              onClick={() => setShowMergeModal(false)}
              className="absolute -top-4 -right-4 w-10 h-10 bg-error text-white border-4 border-black-border rounded-full flex items-center justify-center font-bold text-xl hover:scale-110 transition-transform z-10 shadow-[2px_2px_0px_0px_#141414]"
            >
              X
            </button>

            <h2 className="font-headline-lg text-3xl mb-4 uppercase -skew-x-2 border-b-4 border-black-border pb-2">
              Merge Topics
            </h2>
            <p className="font-body-md mb-6 font-bold text-on-surface-variant">
              Select redundant or related topics generated by the Mentor AI to merge them into a single canonical tag.
            </p>

            <div className="flex flex-wrap gap-3 mb-8">
              {topics.map((topic) => (
                <button
                  key={topic}
                  onClick={() => {
                    toggleTopic(topic);
                    if (!canonicalName && !selectedTopics.includes(topic)) {
                      setCanonicalName(topic);
                    }
                  }}
                  className={`font-label-mono text-sm px-3 py-2 border-2 border-black-border brutal-shadow transition-colors ${
                    selectedTopics.includes(topic)
                      ? "bg-primary text-on-primary font-bold scale-105"
                      : "bg-surface text-on-surface hover:bg-surface-variant"
                  }`}
                >
                  {topic}
                </button>
              ))}
            </div>

            {selectedTopics.length > 1 && (
              <div className="bg-surface-container p-4 border-4 border-black-border mb-6 rotate-1">
                <label className="font-label-mono text-xs uppercase font-bold mb-2 block">
                  New Canonical Name
                </label>
                <input
                  type="text"
                  value={canonicalName}
                  onChange={(e) => setCanonicalName(e.target.value)}
                  className="w-full bg-surface text-on-surface border-2 border-black-border p-2 font-body-md font-bold focus:outline-none focus:border-primary"
                  placeholder="e.g. Calculus Foundations"
                />
              </div>
            )}

            {mergeError && (
              <div className="mb-4 border-4 border-black-border bg-pow text-white p-2 font-label-mono text-xs uppercase font-bold">
                {mergeError}
              </div>
            )}

            <div className="flex justify-end gap-4">
              <button
                onClick={() => setShowMergeModal(false)}
                className="px-4 py-2 font-label-mono uppercase hover:underline"
              >
                Cancel
              </button>
              <button
                disabled={selectedTopics.length < 2 || !canonicalName.trim() || merging}
                onClick={handleMergeTopics}
                className={`px-6 py-2 border-4 border-black-border font-headline-md uppercase -skew-x-2 brutal-shadow ${
                  selectedTopics.length >= 2 && canonicalName.trim() && !merging
                    ? "bg-pow text-white hover:scale-105 sticker-hover"
                    : "bg-surface-variant text-on-surface-variant opacity-50 cursor-not-allowed"
                }`}
              >
                {merging ? "Merging..." : "Merge Selected"}
              </button>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
