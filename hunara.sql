-- =====================================================================
-- HUNARA - database (MySQL / MariaDB, untuk XAMPP)
-- Struktur dan data awal mengikuti prototype front-end (script.js).
--
-- Cara pakai:
--   1. Jalankan Apache dan MySQL di XAMPP Control Panel.
--   2. Buka http://localhost/phpmyadmin
--   3. Tab "Import" -> pilih file ini -> klik "Import".
--      (database "hunara" dibuat otomatis; boleh di-import ulang, data direset)
--
-- Butuh MariaDB 10.2+ (XAMPP versi 7.2 ke atas sudah cukup).
-- =====================================================================

CREATE DATABASE IF NOT EXISTS hunara
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE hunara;
SET NAMES utf8mb4;

-- Hapus objek lama supaya import bisa diulang (urutan: anak dulu, induk belakangan)
DROP VIEW  IF EXISTS v_ringkasan_dashboard;
DROP VIEW  IF EXISTS v_status_kamar;
DROP TABLE IF EXISTS pembayaran;
DROP TABLE IF EXISTS penghuni;
DROP TABLE IF EXISTS pengajuan;
DROP TABLE IF EXISTS kamar;
DROP TABLE IF EXISTS users;

-- ---------------------------------------------------------------------
-- 1. users : akun login. Username mahasiswa = NPM (FR-02 hak akses per role)
--    Password disimpan sebagai HASH bcrypt, bukan teks asli (NFR-05).
--    Di PHP: password_hash($pw, PASSWORD_DEFAULT) dan password_verify($pw, $hash)
-- ---------------------------------------------------------------------
CREATE TABLE users (
  username       VARCHAR(30)  NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  role           ENUM('mahasiswa','admin') NOT NULL,
  nama           VARCHAR(100) NOT NULL,
  dibuat_pada    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (username)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. kamar : master data kamar. Status Tersedia/Terisi TIDAK disimpan,
--    dihitung otomatis dari penghuni aktif (lihat view v_status_kamar).
-- ---------------------------------------------------------------------
CREATE TABLE kamar (
  no_kamar   VARCHAR(4)   NOT NULL,                 -- contoh: A101, B204
  kapasitas  TINYINT UNSIGNED NOT NULL,
  fasilitas  VARCHAR(255) NOT NULL,
  PRIMARY KEY (no_kamar),
  CONSTRAINT ck_kamar_no   CHECK (no_kamar REGEXP '^[A-Z][0-9]{3}$'),
  CONSTRAINT ck_kamar_kap  CHECK (kapasitas >= 1)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. pengajuan : pengajuan hunian dari mahasiswa (FR-07 s.d. FR-10)
-- ---------------------------------------------------------------------
CREATE TABLE pengajuan (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username           VARCHAR(30)  NOT NULL,
  no_kamar           VARCHAR(4)   NOT NULL,
  tanggal_pengajuan  DATE         NOT NULL,
  mulai              DATE         NOT NULL,
  selesai            DATE         NOT NULL,
  kelas              VARCHAR(30)  NULL,              -- Reguler / Ekstensi / Karyawan
  telepon            VARCHAR(20)  NULL,
  alasan             VARCHAR(300) NULL,
  status             ENUM('Menunggu','Disetujui','Ditolak') NOT NULL DEFAULT 'Menunggu',
  -- Dipakai untuk aturan: satu mahasiswa hanya boleh punya 1 pengajuan "Menunggu"
  username_menunggu  VARCHAR(30)
    GENERATED ALWAYS AS (IF(status = 'Menunggu', username, NULL)) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pengajuan_satu_menunggu (username_menunggu),
  KEY idx_pengajuan_user (username),
  KEY idx_pengajuan_kamar (no_kamar),
  CONSTRAINT fk_pengajuan_user  FOREIGN KEY (username) REFERENCES users (username)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_pengajuan_kamar FOREIGN KEY (no_kamar) REFERENCES kamar (no_kamar)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_pengajuan_tgl CHECK (selesai > mulai)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. penghuni : data hunian. Dibuat saat pengajuan disetujui (FR-10).
-- ---------------------------------------------------------------------
CREATE TABLE penghuni (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username  VARCHAR(30)  NOT NULL,
  no_kamar  VARCHAR(4)   NOT NULL,
  mulai     DATE         NOT NULL,
  selesai   DATE         NOT NULL,
  status    ENUM('Aktif','Selesai') NOT NULL DEFAULT 'Aktif',
  -- Aturan: satu mahasiswa hanya boleh punya 1 hunian "Aktif"
  username_aktif VARCHAR(30)
    GENERATED ALWAYS AS (IF(status = 'Aktif', username, NULL)) STORED,
  PRIMARY KEY (id),
  UNIQUE KEY uq_penghuni_satu_aktif (username_aktif),
  KEY idx_penghuni_user (username),
  KEY idx_penghuni_kamar (no_kamar),
  CONSTRAINT fk_penghuni_user  FOREIGN KEY (username) REFERENCES users (username)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_penghuni_kamar FOREIGN KEY (no_kamar) REFERENCES kamar (no_kamar)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_penghuni_tgl CHECK (selesai > mulai)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. pembayaran : sewa per bulan, dicatat lalu diverifikasi Admin
-- ---------------------------------------------------------------------
CREATE TABLE pembayaran (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  penghuni_id          INT UNSIGNED NOT NULL,
  no_kamar             VARCHAR(4)   NOT NULL,
  periode              CHAR(7)      NOT NULL,        -- format YYYY-MM, contoh 2026-11
  nominal              INT UNSIGNED NOT NULL,        -- rupiah
  tanggal_bayar        DATE         NULL,
  tanggal_verifikasi   DATE         NULL,
  status               ENUM('Belum Dibayar','Menunggu Verifikasi','Lunas')
                       NOT NULL DEFAULT 'Belum Dibayar',
  PRIMARY KEY (id),
  UNIQUE KEY uq_pembayaran_periode (penghuni_id, periode),   -- 1 tagihan per bulan
  KEY idx_pembayaran_kamar (no_kamar),
  CONSTRAINT fk_pembayaran_penghuni FOREIGN KEY (penghuni_id) REFERENCES penghuni (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_pembayaran_kamar FOREIGN KEY (no_kamar) REFERENCES kamar (no_kamar)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_pembayaran_periode CHECK (periode REGEXP '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT ck_pembayaran_nominal CHECK (nominal > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- View: status kamar dan ringkasan dashboard (FR-06, FR-12, FR-16)
-- ---------------------------------------------------------------------
CREATE VIEW v_status_kamar AS
SELECT k.no_kamar,
       k.kapasitas,
       k.fasilitas,
       COUNT(p.id)                                 AS terisi,
       k.kapasitas - COUNT(p.id)                   AS sisa,
       IF(COUNT(p.id) >= k.kapasitas, 'Terisi', 'Tersedia') AS status
FROM kamar k
LEFT JOIN penghuni p ON p.no_kamar = k.no_kamar AND p.status = 'Aktif'
GROUP BY k.no_kamar, k.kapasitas, k.fasilitas;

CREATE VIEW v_ringkasan_dashboard AS
SELECT (SELECT COUNT(*) FROM v_status_kamar WHERE status = 'Tersedia') AS kamar_tersedia,
       (SELECT COUNT(*) FROM v_status_kamar WHERE status = 'Terisi')   AS kamar_terisi,
       (SELECT COUNT(*) FROM penghuni WHERE status = 'Aktif')          AS penghuni_aktif,
       (SELECT COUNT(*) FROM pengajuan WHERE status = 'Menunggu')      AS pengajuan_menunggu;

-- ---------------------------------------------------------------------
-- Trigger: jaga kapasitas kamar tidak terlampaui (FR-12), walau ada bug di PHP
-- ---------------------------------------------------------------------
DELIMITER $$

CREATE TRIGGER trg_penghuni_kapasitas_insert
BEFORE INSERT ON penghuni
FOR EACH ROW
BEGIN
  DECLARE v_kap INT;
  DECLARE v_isi INT;
  IF NEW.status = 'Aktif' THEN
    SELECT kapasitas INTO v_kap FROM kamar WHERE no_kamar = NEW.no_kamar;
    SELECT COUNT(*) INTO v_isi FROM penghuni
      WHERE no_kamar = NEW.no_kamar AND status = 'Aktif';
    IF v_isi >= v_kap THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kamar sudah penuh';
    END IF;
  END IF;
END$$

CREATE TRIGGER trg_penghuni_kapasitas_update
BEFORE UPDATE ON penghuni
FOR EACH ROW
BEGIN
  DECLARE v_kap INT;
  DECLARE v_isi INT;
  IF NEW.status = 'Aktif' THEN
    SELECT kapasitas INTO v_kap FROM kamar WHERE no_kamar = NEW.no_kamar;
    SELECT COUNT(*) INTO v_isi FROM penghuni
      WHERE no_kamar = NEW.no_kamar AND status = 'Aktif' AND id <> NEW.id;
    IF v_isi >= v_kap THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Kamar sudah penuh';
    END IF;
  END IF;
END$$

CREATE TRIGGER trg_kamar_kapasitas_update
BEFORE UPDATE ON kamar
FOR EACH ROW
BEGIN
  DECLARE v_isi INT;
  IF NEW.kapasitas < OLD.kapasitas THEN
    SELECT COUNT(*) INTO v_isi FROM penghuni
      WHERE no_kamar = OLD.no_kamar AND status = 'Aktif';
    IF NEW.kapasitas < v_isi THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Kapasitas tidak boleh kurang dari jumlah penghuni aktif';
    END IF;
  END IF;
END$$

DELIMITER ;

-- =====================================================================
-- DATA AWAL (sama dengan akun dan data contoh di prototype)
-- Password mahasiswa: demo123    Password admin: 112918
-- Password disimpan sebagai hash bcrypt. Ganti setelah dipakai sungguhan.
-- =====================================================================

INSERT INTO users (username, password_hash, role, nama) VALUES ('202343500123', '$2y$10$TYhb4vk0JuYk46DX7HFrg.XkHKDOmy5HNe6QCSrBpqajs6vO8VbDS', 'mahasiswa', 'Rachma Assyifa');

INSERT INTO users (username, password_hash, role, nama) VALUES ('202343500087', '$2y$10$TYhb4vk0JuYk46DX7HFrg.XkHKDOmy5HNe6QCSrBpqajs6vO8VbDS', 'mahasiswa', 'Afifah Achmad Nurzaki');

INSERT INTO users (username, password_hash, role, nama) VALUES ('202343500092', '$2y$10$TYhb4vk0JuYk46DX7HFrg.XkHKDOmy5HNe6QCSrBpqajs6vO8VbDS', 'mahasiswa', 'Siti Aisyah');

INSERT INTO users (username, password_hash, role, nama) VALUES ('hunadmin', '$2y$10$4.2wXTW16OlnnqYgBhRADecQGTbvt9b/iaVbxIh2o67b29J4/u1wq', 'admin', 'Admin HUNARA');

INSERT INTO kamar (no_kamar, kapasitas, fasilitas) VALUES
('A101', 1, 'Kasur, lemari, meja belajar'),
('A102', 2, 'Kasur, lemari, meja belajar'),
('A103', 2, 'Kasur, lemari, kipas angin'),
('A104', 3, 'Kasur, lemari, meja belajar'),
('B201', 2, 'Kasur, lemari, AC'),
('B202', 3, 'Kasur, lemari, AC'),
('B203', 2, 'Kasur, lemari, kipas angin'),
('B204', 3, 'Kasur, lemari, meja belajar');

INSERT INTO pengajuan (id, username, no_kamar, tanggal_pengajuan, mulai, selesai, kelas, telepon, alasan, status) VALUES
(1, '202343500123', 'A102', '2026-11-29', '2026-12-01', '2027-05-31', 'Ekstensi / Karyawan', '0812-0000-1234', 'Rumah jauh dari kampus dan jadwal kuliah sampai malam.', 'Menunggu'),
(2, '202343500087', 'A101', '2026-10-10', '2026-11-01', '2027-04-30', NULL, NULL, NULL, 'Disetujui'),
(3, '202343500092', 'A102', '2026-10-08', '2026-11-01', '2027-04-30', NULL, NULL, NULL, 'Disetujui');

INSERT INTO penghuni (id, username, no_kamar, mulai, selesai, status) VALUES
(1, '202343500087', 'A101', '2026-11-01', '2027-04-30', 'Aktif'),
(2, '202343500092', 'A102', '2026-11-01', '2027-04-30', 'Aktif');

INSERT INTO pembayaran (id, penghuni_id, no_kamar, periode, nominal, tanggal_bayar, tanggal_verifikasi, status) VALUES
(1, 1, 'A101', '2026-11', 500000, '2026-11-03', '2026-11-04', 'Lunas'),
(2, 2, 'A102', '2026-11', 500000, NULL, NULL, 'Belum Dibayar');