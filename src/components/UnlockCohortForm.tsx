"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function UnlockCohortForm({
  slug,
  label,
}: {
  slug: string;
  label: string;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch(`/api/cohorts/${slug}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Invalid access code.");
        setSubmitting(false);
        return;
      }

      router.refresh();
    } catch {
      setError("Network error. Check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 py-12 space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight">{label}</h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Enter the class access code shared in your WhatsApp group to open this folder.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-neutral-200 bg-white p-5 space-y-3 dark:border-neutral-800 dark:bg-neutral-900"
      >
        <label className="block space-y-1 text-xs font-medium">
          <span>Class access code</span>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter code"
            className="w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm font-normal dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100"
            required
          />
        </label>

        {error ? <p className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {submitting ? "Checking..." : "Unlock folder"}
        </button>
      </form>
    </main>
  );
}
