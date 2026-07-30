<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Object-key rules (ADR-0006 §9 / Phase 2.1).
 *
 * object_key is immutable after creation and must never encode display names,
 * product titles, slugs, or dates as identity.
 */
final class StorageObjectKey {
	/**
	 * Reject absolute paths, traversal, null bytes, and backslash segments.
	 *
	 * @throws StorageException
	 */
	public static function assert_relative(string $object_key): void {
		if ($object_key === '') {
			throw (new StorageException('object_key must be non-empty'))
				->contextualize('object_key.assert');
		}
		if (str_contains($object_key, "\0")) {
			throw (new StorageException('object_key must not contain null bytes'))
				->contextualize('object_key.assert', $object_key);
		}
		if ($object_key[0] === '/' || preg_match('#^[A-Za-z]:[\\\\/]#', $object_key)) {
			throw (new StorageException('object_key must be relative — never an absolute filesystem path'))
				->contextualize('object_key.assert');
		}
		if (str_contains($object_key, '..')) {
			throw (new StorageException('object_key must not contain path traversal'))
				->contextualize('object_key.assert', $object_key);
		}
		if (str_contains($object_key, '\\')) {
			throw (new StorageException('object_key must use forward slashes only'))
				->contextualize('object_key.assert', $object_key);
		}
		if (preg_match('#(^|/)\.(/|$)#', $object_key)) {
			throw (new StorageException('object_key must not contain "." path segments'))
				->contextualize('object_key.assert', $object_key);
		}
	}

	/**
	 * True if the key looks like a permanent opaque-id layout (heuristic shield).
	 */
	public static function looks_stable(string $object_key): bool {
		self::assert_relative($object_key);
		if (preg_match('/\s/', $object_key)) {
			return false;
		}
		return true;
	}
}
