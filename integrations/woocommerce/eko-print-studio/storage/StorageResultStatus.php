<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Normalized operation outcomes for Storage drivers (ADR-0006 Phase 1.2).
 *
 * Domain code must branch on these statuses — never on WordPress / FS / DB errors.
 */
final class StorageResultStatus {
	public const SUCCESS = 'success';
	public const NOT_FOUND = 'not_found';
	public const CONFLICT = 'conflict';
	public const FAILURE = 'failure';

	/** @return list<string> */
	public static function all(): array {
		return [
			self::SUCCESS,
			self::NOT_FOUND,
			self::CONFLICT,
			self::FAILURE,
		];
	}

	public static function is_valid(string $status): bool {
		return in_array($status, self::all(), true);
	}
}
