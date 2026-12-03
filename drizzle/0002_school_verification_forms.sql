ALTER TABLE "attendance_checkin" ALTER COLUMN "days_present" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "attendance_checkin" ADD COLUMN "days" jsonb;--> statement-breakpoint
ALTER TABLE "attendance_checkin" ADD COLUMN "verified_present" integer;--> statement-breakpoint
ALTER TABLE "attendance_checkin" ADD COLUMN "verified_late" integer;--> statement-breakpoint
ALTER TABLE "attendance_checkin" ADD COLUMN "mismatch" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "form" ADD COLUMN "recipient_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "form" ADD COLUMN "links" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "eligibility_note" text;