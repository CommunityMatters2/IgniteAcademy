CREATE TABLE "feed_post" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"image_key" text,
	"image_type" text,
	"pinned" boolean DEFAULT false NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"hidden_reason" text,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_comment" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"user_id" text NOT NULL,
	"body" text NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_reaction" (
	"post_id" text NOT NULL,
	"user_id" text NOT NULL,
	"reaction" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_reaction_post_id_user_id_pk" PRIMARY KEY("post_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "feed_report" (
	"id" text PRIMARY KEY NOT NULL,
	"post_id" text NOT NULL,
	"comment_id" text,
	"reporter_id" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feed_post" ADD CONSTRAINT "feed_post_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_comment" ADD CONSTRAINT "feed_comment_post_id_feed_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."feed_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_comment" ADD CONSTRAINT "feed_comment_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_reaction" ADD CONSTRAINT "feed_reaction_post_id_feed_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."feed_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_reaction" ADD CONSTRAINT "feed_reaction_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_report" ADD CONSTRAINT "feed_report_post_id_feed_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."feed_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_report" ADD CONSTRAINT "feed_report_comment_id_feed_comment_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."feed_comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_report" ADD CONSTRAINT "feed_report_reporter_id_user_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feed_post_created_idx" ON "feed_post" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "feed_post_user_idx" ON "feed_post" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "feed_comment_post_idx" ON "feed_comment" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "feed_report_status_idx" ON "feed_report" USING btree ("status");