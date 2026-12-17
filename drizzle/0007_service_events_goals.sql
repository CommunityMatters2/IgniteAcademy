CREATE TABLE "service_event" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"date" date,
	"default_hours" numeric(5, 2) DEFAULT 2 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "service_hours_goal" numeric(6, 2);--> statement-breakpoint
ALTER TABLE "service_hour" ADD COLUMN "event_id" text;--> statement-breakpoint
ALTER TABLE "service_hour" ADD CONSTRAINT "service_hour_event_id_service_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."service_event"("id") ON DELETE set null ON UPDATE no action;