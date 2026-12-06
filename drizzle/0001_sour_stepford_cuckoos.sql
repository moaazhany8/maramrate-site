CREATE TABLE `maram_daily_reviews` (
	`reviewDate` varchar(10) NOT NULL,
	`score` int NOT NULL,
	`traits` text NOT NULL,
	`note` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `maram_daily_reviews_reviewDate` PRIMARY KEY(`reviewDate`)
);
