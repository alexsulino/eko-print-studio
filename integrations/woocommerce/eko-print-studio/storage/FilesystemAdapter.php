<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Low-level filesystem port used only by {@see FilesystemDriver} (ADR-0006).
 *
 * Absolute paths are runtime-only — never stored in the index / DB.
 */
interface FilesystemAdapter {
	/** Absolute root directory for all Eko storage (e.g. …/uploads/eko-print-studio). */
	public function absolute_root(): string;

	public function write(string $relative_path, string $bytes): void;

	public function read(string $relative_path): ?string;

	public function delete(string $relative_path): void;

	public function mkdir(string $relative_path): void;

	public function rmdir_recursive(string $relative_path): void;

	public function exists(string $relative_path): bool;

	public function is_dir(string $relative_path): bool;

	public function rename(string $from_relative, string $to_relative): void;

	/**
	 * Resolve a relative path to an absolute path under root, or throw.
	 *
	 * @throws StorageException On traversal / escape from root.
	 */
	public function resolve_absolute(string $relative_path): string;
}
