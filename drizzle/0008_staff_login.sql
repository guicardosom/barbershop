CREATE TYPE "public"."staff_role" AS ENUM('owner', 'barber');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_user_provider_key" UNIQUE("user_id","provider_id")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_key" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role" "staff_role" DEFAULT 'barber' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_key" UNIQUE("email"),
	CONSTRAINT "user_email_lower_case" CHECK ("user"."email" = lower("user"."email"))
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
ALTER TABLE "barbers" ADD CONSTRAINT "barbers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "barbers" ADD CONSTRAINT "barbers_user_id_key" UNIQUE("user_id");--> statement-breakpoint
-- Hand-added: what the app may do with the logins. No DELETE on "account"
-- (deleting a user cascades to it), no UPDATE on "user" (roles never change at
-- runtime) and nothing on "verification" (unused). See src/db/app-role.db.test.ts.
GRANT SELECT, INSERT, DELETE ON "user" TO "barbershop_app";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "account" TO "barbershop_app";--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON "session" TO "barbershop_app";--> statement-breakpoint
-- Hand-written: only a member of the table owner's role (migrations and
-- `pnpm staff:owner`) may create, change or remove an owner. The app may still
-- save a new password hash on an owner's login, or the owner could not change it.
CREATE FUNCTION "public"."is_table_owner"() RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
	SELECT pg_has_role(current_user, c.relowner, 'MEMBER')
	FROM pg_class c WHERE c.oid = 'public."user"'::regclass
$$;--> statement-breakpoint
CREATE FUNCTION "public"."protect_owner_user"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
	IF NOT public.is_table_owner() THEN
		IF (TG_OP <> 'INSERT' AND OLD.role = 'owner') OR (TG_OP <> 'DELETE' AND NEW.role = 'owner') THEN
			RAISE EXCEPTION 'the app may not create, change or remove an owner' USING ERRCODE = '42501';
		END IF;
	END IF;
	IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
	RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "user_protect_owner" BEFORE INSERT OR UPDATE OR DELETE ON "public"."user"
FOR EACH ROW EXECUTE FUNCTION "public"."protect_owner_user"();--> statement-breakpoint
CREATE FUNCTION "public"."protect_owner_account"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
	IF public.is_table_owner() THEN
		IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
		RETURN NEW;
	END IF;
	-- An owner's login may only get a new password.
	IF TG_OP = 'UPDATE' AND NEW.id = OLD.id AND NEW.user_id = OLD.user_id
		AND NEW.account_id = OLD.account_id AND NEW.provider_id = OLD.provider_id THEN
		RETURN NEW;
	END IF;
	IF TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM public."user" u WHERE u.id = OLD.user_id AND u.role = 'owner') THEN
		RAISE EXCEPTION 'the app may not change an owner''s login' USING ERRCODE = '42501';
	END IF;
	IF TG_OP <> 'DELETE' AND EXISTS (SELECT 1 FROM public."user" u WHERE u.id = NEW.user_id AND u.role = 'owner') THEN
		RAISE EXCEPTION 'the app may not change an owner''s login' USING ERRCODE = '42501';
	END IF;
	IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
	RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "account_protect_owner" BEFORE INSERT OR UPDATE OR DELETE ON "public"."account"
FOR EACH ROW EXECUTE FUNCTION "public"."protect_owner_account"();
