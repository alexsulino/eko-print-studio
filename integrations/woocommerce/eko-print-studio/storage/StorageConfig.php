<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Internal storage configuration (ADR-0006).
 *
 * Not exposed in admin UI. Default remains `inline` (current WP meta / transients).
 *
 * Controlled activation:
 * - `eko_ps_storage_driver` filter selects the driver for StorageManager::instance()
 *   / StorageDriverFactory (validation / tooling).
 * - SessionRepository commerce blobs are pinned to InlineDatabaseDriver until
 *   dual-read exists — flipping the filter alone must not break RESUME.
 *
 * Rollback: remove the filter (or return `inline`) — no data migration required
 * for commerce, which never left meta.
 */
final class StorageConfig {
	public const DRIVER_INLINE = 'inline';
	public const DRIVER_FILESYSTEM = 'filesystem';

	/**
	 * Active driver id for StorageManager::instance() / factory.
	 * Default: {@see DRIVER_INLINE}.
	 *
	 * Optional filter `eko_ps_storage_driver` — values: inline | filesystem.
	 */
	public static function driver_id(): string {
		$id = self::DRIVER_INLINE;
		if (function_exists('apply_filters')) {
			$filtered = apply_filters('eko_ps_storage_driver', $id);
			if (is_string($filtered) && $filtered !== '') {
				$id = $filtered;
			}
		}
		if ($id !== self::DRIVER_INLINE && $id !== self::DRIVER_FILESYSTEM) {
			return self::DRIVER_INLINE;
		}
		return $id;
	}

	/** Commerce persistence driver — always inline until dual-read. */
	public static function commerce_driver_id(): string {
		return self::DRIVER_INLINE;
	}
}
