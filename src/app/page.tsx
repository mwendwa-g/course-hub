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
    <main className="mx-auto w-full max-w-xl px-4 py-8 space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Course Hub</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          One clean folder per semester cohort for notes, class links, files, and comments.
        </p>
      </header>

      <section className="rounded-lg border border-neutral-200 bg-white p-5 space-y-3 dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-base font-semibold">Open a class folder</h2>
        <form onSubmit={handleJump} className="flex gap-2">
          <input
            type="text"
            value={jumpSlug}
            onChange={(e) => setJumpSlug(e.target.value)}
            placeholder="e.g. 2026-csf-y4s1"
            className="flex-1 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            required
          />
          <button
            type="submit"
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            Open
          </button>
        </form>
      </section>
    </main>
  );
}