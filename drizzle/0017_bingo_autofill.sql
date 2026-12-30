CREATE TABLE `bingo_skips` (
	`challenge_id` text NOT NULL,
	`user_id` text NOT NULL,
	`work_id` text NOT NULL,
	PRIMARY KEY(`challenge_id`, `user_id`, `work_id`),
	FOREIGN KEY (`challenge_id`) REFERENCES `challenges`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `bingo_squares` ADD `auto` integer DEFAULT false NOT NULL;