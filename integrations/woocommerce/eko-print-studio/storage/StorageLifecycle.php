<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Lifecycle operations contract (ADR-0006 Phase 1.2).
 *
 * Documents expected behavior for every StorageDriver. Not a runtime state machine.
 *
 * | Op     | Behavior |
 * |--------|----------|
 * | create | Allocates permanent identity; object_key immutable thereafter |
 * | read   | Returns payload/object or not_found (null / StorageResult::not_found) |
 * | update | Mutates payload/metadata; **preserves object_key** |
 * | delete | Removes the logical object (and bytes for that key) |
 * | exists | True iff a readable object exists for the key |
 */
final class StorageLifecycle {
	public const CREATE = 'create';
	public const READ = 'read';
	public const UPDATE = 'update';
	public const DELETE = 'delete';
	public const EXISTS = 'exists';

	/** @return list<string> */
	public static function operations(): array {
		return [
			self::CREATE,
			self::READ,
			self::UPDATE,
			self::DELETE,
			self::EXISTS,
		];
	}
}
