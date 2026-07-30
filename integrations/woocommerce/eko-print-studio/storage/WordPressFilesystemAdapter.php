<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * WordPress uploads-based adapter (ADR-0006 Phase 2).
 *
 * Root: {wp_upload_dir}/eko-print-studio
 * Absolute paths never leave this adapter into the DB/index.
 */
final class WordPressFilesystemAdapter implements FilesystemAdapter {
	private LocalFilesystemAdapter $inner;

	public function __construct(?string $absolute_root = null) {
		if ($absolute_root !== null && $absolute_root !== '') {
			$this->inner = new LocalFilesystemAdapter($absolute_root);
			return;
		}
		if (!function_exists('wp_upload_dir')) {
			throw new StorageException('WordPressFilesystemAdapter requires wp_upload_dir() or an explicit root');
		}
		$upload = wp_upload_dir();
		if (!empty($upload['error'])) {
			throw new StorageWriteException('wp_upload_dir error: ' . (string) $upload['error']);
		}
		$base = rtrim(str_replace('\\', '/', (string) ($upload['basedir'] ?? '')), '/');
		if ($base === '') {
			throw new StorageException('wp_upload_dir basedir is empty');
		}
		$this->inner = new LocalFilesystemAdapter($base . '/eko-print-studio');
	}

	public function absolute_root(): string {
		return $this->inner->absolute_root();
	}

	public function write(string $relative_path, string $bytes): void {
		$this->inner->write($relative_path, $bytes);
	}

	public function read(string $relative_path): ?string {
		return $this->inner->read($relative_path);
	}

	public function delete(string $relative_path): void {
		$this->inner->delete($relative_path);
	}

	public function mkdir(string $relative_path): void {
		$this->inner->mkdir($relative_path);
	}

	public function rmdir_recursive(string $relative_path): void {
		$this->inner->rmdir_recursive($relative_path);
	}

	public function exists(string $relative_path): bool {
		return $this->inner->exists($relative_path);
	}

	public function is_dir(string $relative_path): bool {
		return $this->inner->is_dir($relative_path);
	}

	public function rename(string $from_relative, string $to_relative): void {
		$this->inner->rename($from_relative, $to_relative);
	}

	public function resolve_absolute(string $relative_path): string {
		return $this->inner->resolve_absolute($relative_path);
	}
}
