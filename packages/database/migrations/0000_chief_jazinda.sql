CREATE TABLE `cast_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`track_id` text NOT NULL,
	`source_type` text NOT NULL,
	`upstream_url` text,
	`upstream_headers` blob,
	`local_file_id` text,
	`mime_type` text,
	`expires_at` text NOT NULL,
	`max_bytes` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `playback_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`track_id`) REFERENCES `tracks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`local_file_id`) REFERENCES `local_files`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `devices` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_device_id` text NOT NULL,
	`name` text NOT NULL,
	`model` text,
	`online` integer NOT NULL,
	`capabilities_json` text NOT NULL,
	`last_seen_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `provider_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `devices_account_provider_unique` ON `devices` (`account_id`,`provider_device_id`);--> statement-breakpoint
CREATE TABLE `favorites` (
	`account_id` text NOT NULL,
	`track_id` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`account_id`, `track_id`),
	FOREIGN KEY (`account_id`) REFERENCES `provider_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`track_id`) REFERENCES `tracks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `local_files` (
	`id` text PRIMARY KEY NOT NULL,
	`track_id` text NOT NULL,
	`root_id` text NOT NULL,
	`relative_path` text NOT NULL,
	`absolute_path` text NOT NULL,
	`file_name` text NOT NULL,
	`extension` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`mtime_ms` integer NOT NULL,
	`format` text,
	`bitrate` integer,
	`sample_rate` integer,
	`channels` integer,
	`cover_cache_path` text,
	`missing` integer NOT NULL,
	`last_seen_at` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`track_id`) REFERENCES `tracks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`root_id`) REFERENCES `local_scan_roots`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `local_files_root_path_unique` ON `local_files` (`root_id`,`relative_path`);--> statement-breakpoint
CREATE INDEX `local_files_track_idx` ON `local_files` (`track_id`);--> statement-breakpoint
CREATE INDEX `local_files_missing_idx` ON `local_files` (`missing`);--> statement-breakpoint
CREATE TABLE `local_scan_roots` (
	`id` text PRIMARY KEY NOT NULL,
	`path` text NOT NULL,
	`is_default` integer NOT NULL,
	`enabled` integer NOT NULL,
	`scan_status` text NOT NULL,
	`last_scan_at` text,
	`error_message` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `local_scan_roots_path_unique` ON `local_scan_roots` (`path`);--> statement-breakpoint
CREATE TABLE `pairing_codes` (
	`id` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `play_events` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`track_id` text NOT NULL,
	`target_type` text NOT NULL,
	`device_id` text,
	`event` text NOT NULL,
	`position_ms` integer,
	`error_code` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `play_events_created_idx` ON `play_events` (`created_at`);--> statement-breakpoint
CREATE TABLE `playback_queue_items` (
	`queue_id` text NOT NULL,
	`position` integer NOT NULL,
	`track_id` text NOT NULL,
	PRIMARY KEY(`queue_id`, `position`),
	FOREIGN KEY (`queue_id`) REFERENCES `playback_queues`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`track_id`) REFERENCES `tracks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `playback_queue_items_track_idx` ON `playback_queue_items` (`track_id`);--> statement-breakpoint
CREATE TABLE `playback_queues` (
	`id` text PRIMARY KEY NOT NULL,
	`source_type` text NOT NULL,
	`source_id` text,
	`title` text NOT NULL,
	`current_index` integer NOT NULL,
	`mode` text NOT NULL,
	`revision` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `playback_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`revision` integer NOT NULL,
	`target_type` text NOT NULL,
	`device_id` text,
	`queue_id` text,
	`queue_index` integer,
	`track_id` text NOT NULL,
	`state` text NOT NULL,
	`position_ms` integer NOT NULL,
	`duration_ms` integer,
	`volume` integer,
	`mode` text,
	`speed` real,
	`cast_grant_id` text,
	`error_code` text,
	`error_message` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`queue_id`) REFERENCES `playback_queues`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`track_id`) REFERENCES `tracks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `playback_sessions_target_state_idx` ON `playback_sessions` (`target_type`,`state`);--> statement-breakpoint
CREATE INDEX `playback_sessions_device_state_idx` ON `playback_sessions` (`device_id`,`state`);--> statement-breakpoint
CREATE INDEX `playback_sessions_queue_idx` ON `playback_sessions` (`queue_id`);--> statement-breakpoint
CREATE INDEX `playback_sessions_created_idx` ON `playback_sessions` (`created_at`);--> statement-breakpoint
CREATE TABLE `playlist_tracks` (
	`playlist_id` text NOT NULL,
	`track_id` text NOT NULL,
	`position` integer NOT NULL,
	`added_at` text NOT NULL,
	PRIMARY KEY(`playlist_id`, `track_id`),
	FOREIGN KEY (`playlist_id`) REFERENCES `playlists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`track_id`) REFERENCES `tracks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `playlist_tracks_position_idx` ON `playlist_tracks` (`playlist_id`,`position`);--> statement-breakpoint
CREATE TABLE `playlists` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`provider_playlist_id` text NOT NULL,
	`account_id` text NOT NULL,
	`name` text NOT NULL,
	`cover_url` text,
	`track_count` integer,
	`is_favorite` integer NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `provider_accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `playlists_provider_playlist_unique` ON `playlists` (`provider`,`provider_playlist_id`);--> statement-breakpoint
CREATE TABLE `plugins` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`version` text NOT NULL,
	`enabled` integer NOT NULL,
	`config_json` text NOT NULL,
	`permissions_json` text NOT NULL,
	`installed_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `provider_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`provider_user_id` text NOT NULL,
	`display_name` text NOT NULL,
	`encrypted_payload` blob NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `provider_accounts_provider_user_unique` ON `provider_accounts` (`provider`,`provider_user_id`);--> statement-breakpoint
CREATE TABLE `remote_clients` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`token_hash` text NOT NULL,
	`last_ip` text,
	`last_seen_at` text,
	`revoked_at` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value_json` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tracks` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`provider_track_id` text NOT NULL,
	`title` text NOT NULL,
	`artists_json` text NOT NULL,
	`album` text,
	`duration_ms` integer,
	`cover_url` text,
	`playable` integer NOT NULL,
	`raw_json` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tracks_provider_track_unique` ON `tracks` (`provider`,`provider_track_id`);--> statement-breakpoint
CREATE INDEX `tracks_title_idx` ON `tracks` (`title`);