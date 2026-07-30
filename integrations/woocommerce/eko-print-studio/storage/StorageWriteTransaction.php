<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Stages for a single-object filesystem write (ADR-0006 Phase 2.1).
 *
 * temporary write → validation → commit → index → cleanup
 * Avoids orphan bytes without index and incomplete objects.
 */
final class StorageWriteTransaction {
	public const STAGE_TEMP = 'temporary_write';
	public const STAGE_VALIDATE = 'validation';
	public const STAGE_COMMIT = 'commit';
	public const STAGE_INDEX = 'index';
	public const STAGE_CLEANUP = 'cleanup';

	public string $object_key;
	public string $stage;
	public bool $committed = false;
	public ?string $temp_relative = null;

	public function __construct(string $object_key) {
		StorageObjectKey::assert_relative($object_key);
		$this->object_key = $object_key;
		$this->stage = self::STAGE_TEMP;
	}

	/** @return list<string> */
	public static function stages(): array {
		return [
			self::STAGE_TEMP,
			self::STAGE_VALIDATE,
			self::STAGE_COMMIT,
			self::STAGE_INDEX,
			self::STAGE_CLEANUP,
		];
	}
}
