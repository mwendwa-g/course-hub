"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();
  const [jumpSlug, setJumpSlug] = useState("2026-csf-y4s1");

  function handleJump(e: FormEvent) {
    e.preventDefault();
    const cleaned = jumpSlug
      .trim()
      .toLowerCase()
      .replace(/^\/+|\/+$/g, "")
      .replace(/[^a-z0-9-]+/g, "-");
    if (!cleaned) return;
    router.push(`/${cleaned}`);
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10 space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Course Hub</h1>
        <p className="text-sm text-neutral-600">
          One clean folder per semester cohort for notes, class links, files, and comments.
        </p>
      </header>

      <section className="rounded-lg border border-neutral-200 bg-white p-5 space-y-3">
        <h2 className="text-base font-semibold">Open your class folder</h2>
        <form onSubmit={handleJump} className="flex gap-2">
          <input
            type="text"
            value={jumpSlug}
            onChange={(e) => setJumpSlug(e.target.value)}
            placeholder="e.g. 2026-csf-y4s1"
            className="flex-1 rounded-md border border-neutral-300 px-3 py-2 text-sm"
            required
          />
          <button
            type="submit"
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Open
          </button>
        </form>
      </section>

      {/*
        Create-cohort form hidden while piloting with 2026 CSF Y4S1 only.
        POST /api/cohorts stays intact when opening this up to other classes.
      */}
    </main>
  );
}
