CREATE TABLE "school_checkin" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"month" text NOT NULL,
	"gpa" text,
	"all_passing" boolean,
	"days_absent" integer,
	"times_late" integer,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"review_note" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_checkin_file" (
	"id" text PRIMARY KEY NOT NULL,
	"checkin_id" text NOT NULL,
	"kind" text NOT NULL,
	"file_key" text NOT NULL,
	"file_name" text,
	"content_type" text,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "school_status" text DEFAULT 'in_school' NOT NULL;--> statement-breakpoint
ALTER TABLE "school_checkin" ADD CONSTRAINT "school_checkin_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_checkin_file" ADD CONSTRAINT "school_checkin_file_checkin_id_school_checkin_id_fk" FOREIGN KEY ("checkin_id") REFERENCES "public"."school_checkin"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "school_checkin_user_month_idx" ON "school_checkin" USING btree ("user_id","month");--> statement-breakpoint
CREATE INDEX "school_checkin_file_checkin_idx" ON "school_checkin_file" USING btree ("checkin_id");