ALTER TABLE `copies` ADD `reminded_for` text;--> statement-breakpoint
ALTER TABLE `user` ADD `loan_reminders` integer DEFAULT true NOT NULL;