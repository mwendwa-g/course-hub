import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { cohorts, units } from "@/db/schema";
import { getCohortSession } from "@/lib/session";
import { UnlockCohortForm } from "@/components/UnlockCohortForm";
import { AddUnitForm } from "@/components/AddUnitForm";

export default async function CohortPage({
  params,
  searchParams,
}: {
  params: Promise<{ cohortSlug: string }>;
  searchParams: Promise<{ code?: string }>;
}) {
  const { cohortSlug } = await params;
  const { code } = await searchParams;
  const normalizedSlug = cohortSlug.trim().toLowerCase();

  if (code) {
    redirect(`/api/cohorts/${normalizedSlug}/join?code=${encodeURIComponent(code)}`);
  }

  const [cohort] = await db
    .select()
    .from(cohorts)
    .where(eq(cohorts.slug, normalizedSlug))
    .limit(1);

  if (!cohort) {
    notFound();
  }

  const label = `${cohort.calendarYear} ${cohort.programme} ${cohort.level}`;
  const session = await getCohortSession(cohort.id);

  if (!session || session.accessVersion !== cohort.accessVersion) {
    return <UnlockCohortForm slug={cohort.slug} label={label} />;
  }

  const cohortUnits = await db
    .select()
    .from(units)
    .where(eq(units.cohortId, cohort.id))
    .orderBy(asc(units.code));

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 space-y-6">
      <header className="flex items-center justify-between gap-4 border-b border-neutral-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{label}</h1>
          <p className="text-xs text-neutral-600">
            /{cohort.slug} · {session.role === "admin" ? "Admin mode" : "Class member"}
          </p>
        </div>
        <Link href="/" className="text-xs text-neutral-600 underline">
          All cohorts
        </Link>
      </header>

      {cohortUnits.length === 0 ? (
        <p className="text-sm text-neutral-600">No units added yet.</p>
      ) : (
        <ul className="space-y-2">
          {cohortUnits.map((unit) => (
            <li key={unit.id}>
              <Link
                href={`/${cohort.slug}/${unit.id}`}
                className="block rounded-lg border border-neutral-200 p-4 hover:border-neutral-400"
              >
                <p className="text-xs font-semibold text-neutral-500">{unit.code}</p>
                <p className="text-base font-medium">{unit.title}</p>
                {unit.lecturerName ? (
                  <p className="mt-1 text-xs text-neutral-600">{unit.lecturerName}</p>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}

      {session.role === "admin" ? <AddUnitForm slug={cohort.slug} /> : null}
    </main>
  );
}
