ALTER TABLE `lists` ADD `goal_target` integer;--> statement-breakpoint
ALTER TABLE `lists` ADD `due_on` text;--> statement-breakpoint
ALTER TABLE `lists` ADD `has_goal` integer DEFAULT false NOT NULL;