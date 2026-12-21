"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function AddUnitForm({ slug }: { slug: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [lecturerName, setLecturerName] = useState("");
  const [lecturerEmail, setLecturerEmail] = useState("");
  const [lecturerPhone, setLecturerPhone] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch(`/api/cohorts/${slug}/units`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          title,
          lecturerName,
          lecturerEmail,
          lecturerPhone,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Could not add unit.");
        setSubmitting(false);
        return;
      }

      setCode("");
      setTitle("");
      setLecturerName("");
      setLecturerEmail("");
      setLecturerPhone("");
      setSubmitting(false);
      router.refresh();
    } catch {
      setError("Network error. Check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-lg border border-neutral-200 p-4 space-y-3"
    >
      <h2 className="text-sm font-semibold">Add a unit</h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Code (e.g. CSF 411)"
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
          required
        />
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Unit title"
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm sm:col-span-2"
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="text"
          value={lecturerName}
          onChange={(e) => setLecturerName(e.target.value)}
          placeholder="Lecturer name (optional)"
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
        />
        <input
          type="email"
          value={lecturerEmail}
          onChange={(e) => setLecturerEmail(e.target.value)}
          placeholder="Lecturer email (optional)"
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
        />
        <input
          type="tel"
          value={lecturerPhone}
          onChange={(e) => setLecturerPhone(e.target.value)}
          placeholder="Lecturer phone (optional)"
          className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
        />
      </div>

      {error ? <p className="text-xs text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={submitting}
        className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
      >
        {submitting ? "Adding..." : "Add unit"}
      </button>
    </form>
  );
}
