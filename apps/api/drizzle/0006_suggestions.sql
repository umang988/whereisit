CREATE TYPE "public"."affiliation" AS ENUM('none', 'owner_or_staff', 'family_or_friend');--> statement-breakpoint
CREATE TYPE "public"."knowledge_source" AS ENUM('regular', 'once', 'heard');--> statement-breakpoint
CREATE TYPE "public"."suggestion_status" AS ENUM('visible', 'removed');--> statement-breakpoint
CREATE TABLE "suggestion_votes" (
	"user_id" uuid NOT NULL,
	"suggestion_id" uuid NOT NULL,
	"weight" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "suggestion_votes_user_id_suggestion_id_pk" PRIMARY KEY("user_id","suggestion_id")
);
--> statement-breakpoint
CREATE TABLE "suggestions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"client_ref" uuid NOT NULL,
	"body" text NOT NULL,
	"place_id" uuid,
	"knowledge_source" "knowledge_source" NOT NULL,
	"affiliation" "affiliation" NOT NULL,
	"status" "suggestion_status" DEFAULT 'visible' NOT NULL,
	"score" double precision DEFAULT 0 NOT NULL,
	"helpful_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "requests_location_gix";--> statement-breakpoint
ALTER TABLE "requests" ADD COLUMN "suggestions_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "suggestion_votes" ADD CONSTRAINT "suggestion_votes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suggestion_votes" ADD CONSTRAINT "suggestion_votes_suggestion_id_suggestions_id_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."suggestions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_request_id_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."requests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suggestions" ADD CONSTRAINT "suggestions_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "suggestion_votes_suggestion_idx" ON "suggestion_votes" USING btree ("suggestion_id");--> statement-breakpoint
CREATE UNIQUE INDEX "suggestions_author_client_ref_uq" ON "suggestions" USING btree ("author_id","client_ref");--> statement-breakpoint
CREATE UNIQUE INDEX "suggestions_request_place_uq" ON "suggestions" USING btree ("request_id","place_id") WHERE "suggestions"."place_id" is not null and "suggestions"."status" = 'visible';--> statement-breakpoint
CREATE INDEX "suggestions_request_rank_idx" ON "suggestions" USING btree ("request_id","score" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "suggestions_author_created_idx" ON "suggestions" USING btree ("author_id","created_at");--> statement-breakpoint
CREATE INDEX "suggestions_place_idx" ON "suggestions" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "requests_location_geog_gix" ON "requests" USING gist (("location"::geography));