-- AlterTable
ALTER TABLE `authors` ADD COLUMN `merged_into_id` VARCHAR(191) NULL;

-- CreateIndex
CREATE INDEX `authors_merged_into_id_idx` ON `authors`(`merged_into_id`);

-- AddForeignKey
ALTER TABLE `authors` ADD CONSTRAINT `authors_merged_into_id_fkey` FOREIGN KEY (`merged_into_id`) REFERENCES `authors`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
