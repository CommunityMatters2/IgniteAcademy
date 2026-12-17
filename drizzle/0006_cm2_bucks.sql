CREATE TABLE "bucks_event" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"source" text NOT NULL,
	"task_id" text,
	"month" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bucks_submission" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"task_id" text NOT NULL,
	"proof_key" text,
	"content_type" text,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"review_note" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bucks_task" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"emoji" text DEFAULT '💵' NOT NULL,
	"bucks" integer DEFAULT 10 NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"proof_required" boolean DEFAULT true NOT NULL,
	"repeat" text DEFAULT 'once' NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_hour" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"organization" text NOT NULL,
	"activity" text,
	"date" date NOT NULL,
	"hours" numeric(5, 2) NOT NULL,
	"proof_key" text,
	"content_type" text,
	"note" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"review_note" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bucks_event" ADD CONSTRAINT "bucks_event_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bucks_event" ADD CONSTRAINT "bucks_event_task_id_bucks_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."bucks_task"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bucks_submission" ADD CONSTRAINT "bucks_submission_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bucks_submission" ADD CONSTRAINT "bucks_submission_task_id_bucks_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."bucks_task"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_hour" ADD CONSTRAINT "service_hour_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bucks_event_user_idx" ON "bucks_event" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "bucks_submission_user_idx" ON "bucks_submission" USING btree ("user_id","task_id");--> statement-breakpoint
CREATE INDEX "service_hour_user_idx" ON "service_hour" USING btree ("user_id");