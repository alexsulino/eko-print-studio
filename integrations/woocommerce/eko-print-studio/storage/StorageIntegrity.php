<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Integrity helpers for filesystem objects (ADR-0006 Phase 2.1).
 *
 * Structural only for production readiness — does not migrate legacy meta blobs.
 */
final class StorageIntegrity {
	public const ALGORITHM_SHA256 = 'sha256';
	public const SCHEMA_VERSION = 1;

	public static function checksum(string $bytes, string $algorithm = self::ALGORITHM_SHA256): string {
		if ($algorithm !== self::ALGORITHM_SHA256) {
			throw (new StorageException('Unsupported checksum algorithm'))
				->contextualize('integrity.checksum');
		}
		return hash('sha256', $bytes);
	}

	/**
	 * Sidecar / manifest integrity block.
	 *
	 * @return array{
	 *   objectKey: string,
	 *   size: int,
	 *   checksum: string,
	 *   checksumAlgorithm: string,
	 *   schemaVersion: int,
	 *   createdAt: string,
	 *   updatedAt: string
	 * }
	 */
	public static function build_record(string $object_key, string $bytes, ?string $created_at = null): array {
		$now = gmdate('c');
		return [
			'objectKey'          => $object_key,
			'size'               => strlen($bytes),
			'checksum'           => self::checksum($bytes),
			'checksumAlgorithm'  => self::ALGORITHM_SHA256,
			'schemaVersion'      => self::SCHEMA_VERSION,
			'createdAt'          => $created_at ?? $now,
			'updatedAt'          => $now,
		];
	}

	/**
	 * @param array<string, mixed> $record
	 */
	public static function verify(string $bytes, array $record): bool {
		$algo = (string) ($record['checksumAlgorithm'] ?? self::ALGORITHM_SHA256);
		$expected = (string) ($record['checksum'] ?? '');
		if ($expected === '' || $algo !== self::ALGORITHM_SHA256) {
			return false;
		}
		$size = $record['size'] ?? null;
		if ($size !== null && (int) $size !== strlen($bytes)) {
			return false;
		}
		return hash_equals($expected, self::checksum($bytes, $algo));
	}
}
