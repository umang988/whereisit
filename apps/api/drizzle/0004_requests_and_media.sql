CREATE TYPE "public"."media_purpose" AS ENUM('request_photo', 'avatar');--> statement-breakpoint
CREATE TYPE "public"."media_status" AS ENUM('pending', 'ready', 'rejected', 'deleted');--> statement-breakpoint
CREATE TYPE "public"."content_flag" AS ENUM('phone_number', 'link', 'email');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('open', 'answered', 'resolved', 'closed', 'removed');--> statement-breakpoint
CREATE TYPE "public"."request_urgency" AS ENUM('today', 'this_week', 'whenever');--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"purpose" "media_purpose" NOT NULL,
	"status" "media_status" DEFAULT 'pending' NOT NULL,
	"declared_type" text NOT NULL,
	"declared_bytes" integer NOT NULL,
	"object_key" text,
	"width" integer,
	"height" integer,
	"byte_size" integer,
	"attached_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"author_id" uuid NOT NULL,
	"client_ref" uuid NOT NULL,
	"city_id" uuid NOT NULL,
	"locality_id" uuid NOT NULL,
	"location" geometry(Point,4326) NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"category_id" uuid,
	"urgency" "request_urgency" NOT NULL,
	"budget_inr" integer,
	"photo_id" uuid,
	"status" "request_status" DEFAULT 'open' NOT NULL,
	"flags" "content_flag"[] DEFAULT '{}'::content_flag[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requests_photo_id_unique" UNIQUE("photo_id")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "photo_media_id" uuid;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_locality_id_localities_id_fk" FOREIGN KEY ("locality_id") REFERENCES "public"."localities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requests" ADD CONSTRAINT "requests_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_owner_created_idx" ON "media" USING btree ("owner_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "requests_author_client_ref_uq" ON "requests" USING btree ("author_id","client_ref");--> statement-breakpoint
CREATE INDEX "requests_locality_id_idx" ON "requests" USING btree ("locality_id","id");--> statement-breakpoint
CREATE INDEX "requests_author_created_idx" ON "requests" USING btree ("author_id","created_at");--> statement-breakpoint
CREATE INDEX "requests_location_gix" ON "requests" USING gist ("location");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_photo_media_id_media_id_fk" FOREIGN KEY ("photo_media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;