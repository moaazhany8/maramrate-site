CREATE TABLE IF NOT EXISTS `maram_community_ratings` (
  `id` int NOT NULL AUTO_INCREMENT,
  `reviewerOpenId` varchar(64) NOT NULL,
  `reviewerName` varchar(255) NOT NULL,
  `reviewDate` varchar(10) NOT NULL,
  `score` int NOT NULL,
  `traits` text NOT NULL,
  `note` text NOT NULL,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `maram_community_ratings_pk` PRIMARY KEY (`id`),
  CONSTRAINT `maram_rating_reviewer_date_uq` UNIQUE (`reviewerOpenId`, `reviewDate`),
  KEY `maram_rating_date_idx` (`reviewDate`)
);
