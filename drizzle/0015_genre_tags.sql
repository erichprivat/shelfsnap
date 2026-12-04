CREATE TABLE `genre_tags` (
	`user_id` text NOT NULL,
	`work_id` text NOT NULL,
	`badge_id` text NOT NULL,
	`fits` integer NOT NULL,
	PRIMARY KEY(`user_id`, `work_id`, `badge_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade
);
