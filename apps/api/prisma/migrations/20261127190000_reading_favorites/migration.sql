-- Normalize the removed reading status before shrinking the enum.
UPDATE `reading_states` SET `status` = 'UNREAD' WHERE `status` = 'WANT_TO_READ';

-- AlterTable
ALTER TABLE `reading_states`
  MODIFY `status` ENUM('UNREAD', 'READING', 'READ') NOT NULL DEFAULT 'UNREAD',
  ADD COLUMN `favorite` BOOLEAN NOT NULL DEFAULT false;
