CREATE TABLE "subscription_limits" (
	"id" integer PRIMARY KEY NOT NULL,
	"five_hour" jsonb,
	"seven_day" jsonb,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "subscription_limits_single_row" CHECK ("subscription_limits"."id" = 1)
);
