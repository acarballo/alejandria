-- AlterTable
ALTER TABLE `books`
  ADD COLUMN `rating` DOUBLE NULL,
  ADD COLUMN `rating_count` INT NULL,
  ADD COLUMN `rating_source` VARCHAR(64) NULL;
