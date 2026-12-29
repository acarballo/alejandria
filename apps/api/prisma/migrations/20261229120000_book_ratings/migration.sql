-- CreateTable
CREATE TABLE `book_ratings` (
    `book_id` VARCHAR(191) NOT NULL,
    `provider` VARCHAR(64) NOT NULL,
    `rating` DOUBLE NULL,
    `ratings_count` INTEGER NULL,
    `checked_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `book_ratings_provider_checked_at_idx`(`provider`, `checked_at`),
    PRIMARY KEY (`book_id`, `provider`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `book_ratings` ADD CONSTRAINT `book_ratings_book_id_fkey` FOREIGN KEY (`book_id`) REFERENCES `books`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill current aggregate ratings as their original provider
INSERT INTO `book_ratings` (`book_id`, `provider`, `rating`, `ratings_count`, `checked_at`, `updated_at`)
SELECT `id`, COALESCE(`rating_source`, 'legacy'), `rating`, `rating_count`, NULL, CURRENT_TIMESTAMP(3)
FROM `books`
WHERE `rating` IS NOT NULL OR `rating_count` IS NOT NULL;
