<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Builds the active {@see StorageDriver} from {@see StorageConfig}.
 *
 * Concrete drivers are known only here — never inside {@see StorageManager}.
 * Default remains InlineDatabaseDriver. FilesystemDriver is opt-in only.
 */
final class StorageDriverFactory {
	public static function create(?string $driver_id = null): StorageDriver {
		$id = $driver_id ?? StorageConfig::driver_id();
		if ($id === StorageConfig::DRIVER_INLINE) {
			return new InlineDatabaseDriver();
		}
		if ($id === StorageConfig::DRIVER_FILESYSTEM) {
			return new FilesystemDriver();
		}
		throw new StorageException(
			'StorageDriverFactory: unsupported storage_driver "' . $id . '"'
		);
	}
}
