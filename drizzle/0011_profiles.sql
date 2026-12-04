ALTER TABLE `user` ADD `handle` text;--> statement-breakpoint
ALTER TABLE `user` ADD `plate_emblem` text;--> statement-breakpoint
ALTER TABLE `user` ADD `plate_colour` text;--> statement-breakpoint
ALTER TABLE `user` ADD `bio` text;--> statement-breakpoint
CREATE UNIQUE INDEX `user_handle_unique` ON `user` (`handle`);