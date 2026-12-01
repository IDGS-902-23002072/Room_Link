CREATE TABLE `mon_schedule_config` (
	`task` varchar(32) NOT NULL,
	`interval_minutes` smallint unsigned NOT NULL,
	`enabled` tinyint NOT NULL DEFAULT 1,
	`last_run_at` timestamp(6),
	`last_status` varchar(16),
	`last_message` text,
	`updated_at` timestamp(6) NOT NULL DEFAULT (now()),
	CONSTRAINT `mon_schedule_config_task` PRIMARY KEY(`task`)
);
