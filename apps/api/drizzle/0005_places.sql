CREATE TYPE "public"."place_status" AS ENUM('active', 'closed', 'merged', 'removed');--> statement-breakpoint
ALTER TYPE "public"."media_purpose" ADD VALUE 'place_photo';--> statement-breakpoint
CREATE TABLE "places" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_by" uuid NOT NULL,
	"client_ref" uuid NOT NULL,
	"city_id" uuid NOT NULL,
	"locality_id" uuid NOT NULL,
	"location" geometry(Point,4326) NOT NULL,
	"name" text NOT NULL,
	"category_id" uuid NOT NULL,
	"address_text" text,
	"phone_enc" text,
	"hours" jsonb,
	"photo_id" uuid,
	"status" "place_status" DEFAULT 'active' NOT NULL,
	"merged_into_id" uuid,
	"confirmations_count" integer DEFAULT 0 NOT NULL,
	"last_confirmed_at" timestamp with time zone,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"flags" "content_flag"[] DEFAULT '{}'::content_flag[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "places_photo_id_unique" UNIQUE("photo_id")
);
--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_locality_id_localities_id_fk" FOREIGN KEY ("locality_id") REFERENCES "public"."localities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_merged_into_id_places_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "public"."places"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "places_creator_client_ref_uq" ON "places" USING btree ("created_by","client_ref");--> statement-breakpoint
CREATE INDEX "places_locality_id_idx" ON "places" USING btree ("locality_id","id");--> statement-breakpoint
CREATE INDEX "places_creator_created_idx" ON "places" USING btree ("created_by","created_at");--> statement-breakpoint
CREATE INDEX "places_location_geog_gix" ON "places" USING gist (("location"::geography));