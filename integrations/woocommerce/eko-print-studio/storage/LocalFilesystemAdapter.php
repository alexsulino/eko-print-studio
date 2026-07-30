<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Injectable filesystem adapter for tests and non-WP hosts (ADR-0006 Phase 2).
 */
final class LocalFilesystemAdapter implements FilesystemAdapter {
	private string $root;

	public function __construct(string $absolute_root) {
		$root = rtrim(str_replace('\\', '/', $absolute_root), '/');
		if ($root === '') {
			throw new StorageException('LocalFilesystemAdapter: empty root');
		}
		$this->root = $root;
		if (!is_dir($this->root)) {
			if (!@mkdir($this->root, 0755, true) && !is_dir($this->root)) {
				throw (new StorageWriteException('Cannot create storage root'))
					->contextualize('adapter.mkdir', null, 'local-fs');
			}
		}
	}

	public function absolute_root(): string {
		return $this->root;
	}

	public function write(string $relative_path, string $bytes): void {
		try {
			$abs = $this->resolve_absolute($relative_path);
		} catch (StorageException $e) {
			throw $e->contextualize('adapter.write', $relative_path, 'local-fs');
		}
		$dir = dirname($abs);
		if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
			throw (new StorageWriteException('Cannot create directory'))
				->contextualize('adapter.write', $relative_path, 'local-fs');
		}
		$tmp = $abs . '.eko-tmp-' . bin2hex(random_bytes(4));
		if (@file_put_contents($tmp, $bytes) === false) {
			throw (new StorageWriteException('Write failed'))
				->contextualize('adapter.write', $relative_path, 'local-fs');
		}
		if (!@rename($tmp, $abs)) {
			@unlink($tmp);
			throw (new StorageWriteException('Atomic rename failed'))
				->contextualize('adapter.write', $relative_path, 'local-fs');
		}
	}

	public function read(string $relative_path): ?string {
		$abs = $this->resolve_absolute($relative_path);
		if (!is_file($abs)) {
			return null;
		}
		$data = @file_get_contents($abs);
		return $data === false ? null : $data;
	}

	public function delete(string $relative_path): void {
		$abs = $this->resolve_absolute($relative_path);
		if (is_file($abs)) {
			@unlink($abs);
		}
	}

	public function mkdir(string $relative_path): void {
		$abs = $this->resolve_absolute($relative_path);
		if (!is_dir($abs) && !@mkdir($abs, 0755, true) && !is_dir($abs)) {
			throw new StorageWriteException('mkdir failed for ' . $relative_path);
		}
	}

	public function rmdir_recursive(string $relative_path): void {
		$abs = $this->resolve_absolute($relative_path);
		if (!file_exists($abs)) {
			return;
		}
		if (is_file($abs)) {
			@unlink($abs);
			return;
		}
		$iterator = new \RecursiveIteratorIterator(
			new \RecursiveDirectoryIterator($abs, \FilesystemIterator::SKIP_DOTS),
			\RecursiveIteratorIterator::CHILD_FIRST
		);
		foreach ($iterator as $file) {
			/** @var \SplFileInfo $file */
			$path = $file->getPathname();
			if ($file->isDir()) {
				@rmdir($path);
			} else {
				@unlink($path);
			}
		}
		@rmdir($abs);
	}

	public function exists(string $relative_path): bool {
		$abs = $this->resolve_absolute($relative_path);
		return file_exists($abs);
	}

	public function is_dir(string $relative_path): bool {
		return is_dir($this->resolve_absolute($relative_path));
	}

	public function rename(string $from_relative, string $to_relative): void {
		$from = $this->resolve_absolute($from_relative);
		$to = $this->resolve_absolute($to_relative);
		$dir = dirname($to);
		if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
			throw new StorageWriteException('rename: cannot create target dir');
		}
		if (!@rename($from, $to)) {
			throw new StorageWriteException('rename failed');
		}
	}

	public function resolve_absolute(string $relative_path): string {
		StorageObjectKey::assert_relative($relative_path);
		$normalized = str_replace('\\', '/', $relative_path);
		$normalized = ltrim($normalized, '/');
		$candidate = $this->root . '/' . $normalized;
		// Realpath when possible; otherwise lexical containment check.
		$rootReal = realpath($this->root) ?: $this->root;
		$parent = dirname($candidate);
		if (is_dir($parent)) {
			$parentReal = realpath($parent) ?: $parent;
			$base = $parentReal . '/' . basename($candidate);
			$check = str_replace('\\', '/', $base);
			$rootCheck = rtrim(str_replace('\\', '/', $rootReal), '/');
			if ($check !== $rootCheck && !str_starts_with($check, $rootCheck . '/')) {
				throw new StorageAccessDeniedException('Path escapes storage root');
			}
			return $base;
		}
		// Lexical: reject .. already in assert_relative; ensure prefix.
		$check = str_replace('\\', '/', $candidate);
		$rootCheck = rtrim(str_replace('\\', '/', $this->root), '/');
		if ($check !== $rootCheck && !str_starts_with($check, $rootCheck . '/')) {
			throw new StorageAccessDeniedException('Path escapes storage root');
		}
		return $candidate;
	}
}
