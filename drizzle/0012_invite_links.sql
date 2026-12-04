ALTER TABLE `user` ADD `invite_code` text;--> statement-breakpoint
ALTER TABLE `user` ADD `invited_by` text REFERENCES user(id);--> statement-breakpoint
CREATE UNIQUE INDEX `user_invite_code_unique` ON `user` (`invite_code`);