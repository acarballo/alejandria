-- AlterTable
ALTER TABLE `import_jobs` MODIFY `source` ENUM('WATCH', 'UPLOAD', 'SCAN') NOT NULL;
