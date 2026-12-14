-- SPECTRE-130 (DIAMBAR-130) — Schéma MySQL
-- ============================================================================
-- SOURCE UNIQUE DE VÉRITÉ de la structure de la base.
--
-- Ce fichier est exécuté automatiquement par api/db.php à la première requête.
-- Les instructions CREATE DATABASE / USE y sont ignorées dans ce cas, la
-- connexion PDO étant déjà établie sur la bonne base.
--
-- Il peut aussi être importé manuellement : phpMyAdmin, ou
--   mysql -u root -p < database/schema.sql
--
-- Ne JAMAIS redéclarer ces tables en PHP : api/db.php lit ce fichier.
-- Toute évolution de structure se fait ICI.
--
-- Les scores de démonstration ne sont pas ici : api/db.php les insère
-- uniquement si la table `scores` est vide.
--
-- Compatible MySQL 8+ / 9+ (WAMP) & MariaDB 10.4+
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `ac130_gunship`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `ac130_gunship`;

-- Profils joueurs (indicatif, crédits, carrière, médailles)
CREATE TABLE IF NOT EXISTS `players` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `callsign` VARCHAR(32) NOT NULL,
  `player_token` VARCHAR(64) NULL,
  `credits` INT UNSIGNED NOT NULL DEFAULT 250,
  `highest_mission` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `total_kills` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_sorties` INT UNSIGNED NOT NULL DEFAULT 0,
  `tanks_destroyed` INT UNSIGNED NOT NULL DEFAULT 0,
  `missiles_flared` INT UNSIGNED NOT NULL DEFAULT 0,
  `best_survival_wave` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `medals_json` TEXT NULL,
  `preferred_flir` ENUM('WHOT', 'BHOT') NOT NULL DEFAULT 'WHOT',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_callsign` (`callsign`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Améliorations d'armes & systèmes de bord par joueur (niveaux 0 à 3)
CREATE TABLE IF NOT EXISTS `weapon_upgrades` (
  `player_id` INT UNSIGNED NOT NULL,
  `w25_cooling` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `w25_damage` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `w25_firerate` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `w40_magazine` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `w40_reload` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `w40_splash` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `w105_reload` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `w105_power` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `w105_velocity` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `sys_flares` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `sys_optics` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `sys_hull` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`player_id`),
  CONSTRAINT `fk_upgrades_player`
    FOREIGN KEY (`player_id`) REFERENCES `players`(`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Classement des scores (Mode Survie & Mode Campagne)
CREATE TABLE IF NOT EXISTS `scores` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `player_id` INT UNSIGNED NULL,
  `callsign` VARCHAR(32) NOT NULL,
  `mode` ENUM('survival', 'campaign') NOT NULL DEFAULT 'survival',
  `mission_id` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `score` INT UNSIGNED NOT NULL DEFAULT 0,
  `wave_reached` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `kills` INT UNSIGNED NOT NULL DEFAULT 0,
  `accuracy` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `duration_sec` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_mode_score` (`mode`, `score` DESC),
  KEY `idx_mission_score` (`mode`, `mission_id`, `score` DESC),
  CONSTRAINT `fk_scores_player`
    FOREIGN KEY (`player_id`) REFERENCES `players`(`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
