"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function EditUnitForm({
  unit,
}: {
  unit: {
    id: string;
    code: string;
    title: string;
    lecturerName: string | null;
    lecturerEmail: string | null;
    lecturerPhone: string | null;
  };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState(unit.code);
  const [title, setTitle] = useState(unit.title);
  const [lecturerName, setLecturerName] = useState(unit.lecturerName ?? "");
  const [lecturerEmail, setLecturerEmail] = useState(unit.lecturerEmail ?? "");
  const [lecturerPhone, setLecturerPhone] = useState(unit.lecturerPhone ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);

    try {
      const res = await fetch(`/api/units/${unit.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          title,
          lecturerName,
          lecturerEmail,
          lecturerPhone,
        }),
      });
      const text = await res.text();
      let data: { error?: string } = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { error: `Server error (${res.status}).` };
      }

      if (!res.ok) {
        setError(data.error || `Request failed (${res.status}).`);
        setSaving(false);
        return;
      }

      setSaving(false);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Network error. Check your connection and try again.");
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800"
      >
        Edit unit / lecturer
      </button>
    );
  }

  const inputClass =
    "rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-100";

  return (
    <form
      onSubmit={handleSave}
      className="mt-3 rounded-lg border border-neutral-200 bg-white p-4 space-y-3 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Unit code"
          className={inputClass}
          required
        />
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Unit title"
          className={`${inputClass} sm:col-span-2`}
          required
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <input
          type="text"
          value={lecturerName}
          onChange={(e) => setLecturerName(e.target.value)}
          placeholder="Lecturer name"
          className={inputClass}
        />
        <input
          type="email"
          value={lecturerEmail}
          onChange={(e) => setLecturerEmail(e.target.value)}
          placeholder="Lecturer email"
          className={inputClass}
        />
        <input
          type="tel"
          value={lecturerPhone}
          onChange={(e) => setLecturerPhone(e.target.value)}
          placeholder="Lecturer phone"
          className={inputClass}
        />
      </div>

      {error ? <p className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          {saving ? "Saving..." : "Save"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs dark:border-neutral-700"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
