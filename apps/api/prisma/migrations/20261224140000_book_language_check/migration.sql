-- AlterTable
ALTER TABLE `books`
  ADD COLUMN `detected_language` VARCHAR(16) NULL,
  ADD COLUMN `declared_language` TEXT NULL,
  ADD COLUMN `language_confidence` DOUBLE NULL,
  ADD COLUMN `language_checked_at` DATETIME(3) NULL;
