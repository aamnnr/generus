-- Kategori generus hanya lima jenjang: Balita, Caberawit, Pra-Remaja, Remaja, Pra-Nikah.
-- Cakupan sekolah (PAUD/TK–SD, SLTP, SLTA, lulus SLTA) hanya patokan pengelompokan, bukan
-- kategori. Sub-kategori Caberawit (PAUD/TK, SD) dihapus:
--   - generus Caberawit tidak lagi punya kategori;
--   - target kurikulum khusus PAUD/TK atau SD berlaku untuk semua Caberawit;
--   - agenda khusus PAUD/TK atau SD menyasar semua Caberawit.
-- Tabel jenjang_kategori tetap ada (masih bisa dikonfigurasi), hanya isinya dikosongkan.

-- Pemicu validasi dimatikan sementara: kategori dikosongkan sebelum barisnya dihapus, dan
-- pengosongan ini tidak boleh menimpa pencatat perubahan dengan NULL.
ALTER TABLE generus DISABLE TRIGGER generus_before_write;--> statement-breakpoint
ALTER TABLE period_targets DISABLE TRIGGER period_targets_before_write;--> statement-breakpoint

UPDATE generus SET kategori_id = NULL WHERE kategori_id IS NOT NULL;--> statement-breakpoint
UPDATE period_targets SET kategori_id = NULL WHERE kategori_id IS NOT NULL;--> statement-breakpoint
UPDATE agendas SET target_kategori_ids = '{}' WHERE cardinality(target_kategori_ids) > 0;--> statement-breakpoint
DELETE FROM jenjang_kategori;--> statement-breakpoint

ALTER TABLE generus ENABLE TRIGGER generus_before_write;--> statement-breakpoint
ALTER TABLE period_targets ENABLE TRIGGER period_targets_before_write;
