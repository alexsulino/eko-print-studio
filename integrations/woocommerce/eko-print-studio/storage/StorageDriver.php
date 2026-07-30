<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Object storage port (ADR-0006).
 *
 * Lifecycle: create / read / update / delete / exists (+ resolve).
 * Errors: throw {@see StorageException} subclasses — never leak WP/FS types.
 * Results: prefer {@see StorageResult} via StorageManager try_* helpers (Phase 1.2).
 *
 * Filesystem / S3 / GC / locks remain out of scope until later phases.
 */
interface StorageDriver {
	/**
	 * Create object bytes at key. Identity/object_key are permanent once assigned.
	 *
	 * @param mixed $value
	 * @throws StorageException
	 */
	public function create(string $key, mixed $value): void;

	/**
	 * @return mixed|null Null means not found (equivalent to StorageResultStatus::NOT_FOUND).
	 * @throws StorageException
	 */
	public function read(string $key): mixed;

	/**
	 * Update payload at the same object_key — must not rename/move the key.
	 *
	 * @param mixed $value
	 * @throws StorageException
	 */
	public function update(string $key, mixed $value): void;

	/**
	 * @throws StorageException
	 */
	public function delete(string $key): void;

	public function exists(string $key): bool;

	/**
	 * Resolve a public/locator URI when the driver has one.
	 * Inline (meta) storage returns null — bytes live in the DB index medium.
	 */
	public function resolve(string $key): ?string;

	/** Driver id — e.g. `inline`. */
	public function id(): string;
}
