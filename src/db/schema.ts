import {
  pgTable,
  uuid,
  smallint,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export type UploadLink = {
  label: string;
  url: string;
};

export type UploadAttachment = {
  key: string;
  filename: string;
  size_bytes: number;
  mime_type: string;
  sha256: string;
};

export const cohorts = pgTable("cohorts", {
  id: uuid("id").defaultRandom().primaryKey(),
  calendarYear: smallint("calendar_year").notNull(),
  programme: text("programme").notNull(),
  level: text("level").notNull(),
  slug: text("slug").notNull().unique(),
  accessCodeHash: text("access_code_hash").notNull(),
  adminCodeHash: text("admin_code_hash").notNull(),
  accessVersion: integer("access_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const units = pgTable(
  "units",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cohortId: uuid("cohort_id")
      .notNull()
      .references(() => cohorts.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    title: text("title").notNull(),
    lecturerName: text("lecturer_name"),
    lecturerEmail: text("lecturer_email"),
    lecturerPhone: text("lecturer_phone"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("units_cohort_code_uidx").on(table.cohortId, table.code),
    index("idx_units_cohort").on(table.cohortId),
  ]
);

export const uploads = pgTable(
  "uploads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    unitId: uuid("unit_id")
      .notNull()
      .references(() => units.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    bodyText: text("body_text"),
    links: jsonb("links").$type<UploadLink[]>().notNull().default([]),
    attachments: jsonb("attachments").$type<UploadAttachment[]>().notNull().default([]),
    isPinned: boolean("is_pinned").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_uploads_unit_feed").on(table.unitId, table.isPinned, table.createdAt),
  ]
);

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    uploadId: uuid("upload_id")
      .notNull()
      .references(() => uploads.id, { onDelete: "cascade" }),
    authorName: text("author_name").notNull(),
    body: text("body").notNull(),
    attachments: jsonb("attachments").$type<UploadAttachment[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_comments_upload").on(table.uploadId, table.createdAt),
  ]
);
