import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { cohorts, comments, units, uploads } from "@/db/schema";
import { getCohortSession } from "@/lib/session";
import { UnlockCohortForm } from "@/components/UnlockCohortForm";
import { EditUnitForm } from "@/components/EditUnitForm";
import { UploadComposer } from "@/components/UploadComposer";
import { UploadCard, type FeedComment } from "@/components/UploadCard";

const uuidSchema = z.string().uuid();

function toWhatsAppDigits(phone: string): string {
  const digits = phone.replace(/\D+/g, "");
  if (digits.startsWith("0") && digits.length === 10) {
    return `254${digits.slice(1)}`;
  }
  return digits;
}

export default async function UnitPage({
  params,
}: {
  params: Promise<{ cohortSlug: string; unitId: string }>;
}) {
  const { cohortSlug, unitId } = await params;
  const normalizedSlug = cohortSlug.trim().toLowerCase();

  if (!uuidSchema.safeParse(unitId).success) {
    notFound();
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

  const [unit] = await db
    .select()
    .from(units)
    .where(and(eq(units.id, unitId), eq(units.cohortId, cohort.id)))
    .limit(1);

  if (!unit) {
    notFound();
  }

  const unitUploads = await db
    .select()
    .from(uploads)
    .where(eq(uploads.unitId, unit.id))
    .orderBy(desc(uploads.isPinned), desc(uploads.createdAt));

  const uploadIds = unitUploads.map((item) => item.id);
  const commentsByUpload = new Map<string, FeedComment[]>();

  if (uploadIds.length > 0) {
    const commentRows = await db
      .select()
      .from(comments)
      .where(inArray(comments.uploadId, uploadIds))
      .orderBy(asc(comments.createdAt));

    for (const row of commentRows) {
      const bucket = commentsByUpload.get(row.uploadId) ?? [];
      bucket.push({
        id: row.id,
        authorName: row.authorName,
        body: row.body,
        attachments: row.attachments,
        createdAt: row.createdAt.toISOString(),
      });
      commentsByUpload.set(row.uploadId, bucket);
    }
  }

  const waDigits = unit.lecturerPhone ? toWhatsAppDigits(unit.lecturerPhone) : "";
  const isAdmin = session.role === "admin";

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 space-y-6">
      <Link
        href={`/${cohort.slug}`}
        className="text-xs text-neutral-600 underline dark:text-neutral-400"
      >
        ← Back to {label}
      </Link>

      <header className="border-b border-neutral-200 pb-4 space-y-2 dark:border-neutral-800">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              {unit.code}
            </p>
            <h1 className="text-2xl font-bold tracking-tight">{unit.title}</h1>
          </div>
          {isAdmin ? <EditUnitForm unit={unit} /> : null}
        </div>

        {unit.lecturerName || unit.lecturerEmail || unit.lecturerPhone ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-700 dark:text-neutral-300">
            {unit.lecturerName ? <span>{unit.lecturerName}</span> : null}
            {unit.lecturerEmail ? (
              <a href={`mailto:${unit.lecturerEmail}`} className="underline">
                {unit.lecturerEmail}
              </a>
            ) : null}
            {unit.lecturerPhone ? (
              <>
                <a href={`tel:${unit.lecturerPhone}`} className="underline">
                  {unit.lecturerPhone}
                </a>
                {waDigits ? (
                  <a
                    href={`https://wa.me{waDigits}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    WhatsApp
                  </a>
                ) : null}
              </>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Lecturer details not added yet.
          </p>
        )}
      </header>

      <UploadComposer unitId={unit.id} />

      {unitUploads.length === 0 ? (
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Nothing uploaded in this unit yet.
        </p>
      ) : (
        <section className="space-y-4">
          {unitUploads.map((item) => (
            <UploadCard
              key={item.id}
              unitId={unit.id}
              unitCode={unit.code}
              isAdmin={isAdmin}
              upload={{
                id: item.id,
                authorName: item.authorName,
                bodyText: item.bodyText,
                links: item.links,
                attachments: item.attachments,
                isPinned: item.isPinned,
                createdAt: item.createdAt.toISOString(),
                comments: commentsByUpload.get(item.id) ?? [],
              }}
            />
          ))}
        </section>
      )}
    </main>
  );
}
