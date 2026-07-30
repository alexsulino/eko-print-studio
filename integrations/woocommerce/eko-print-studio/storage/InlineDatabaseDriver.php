<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

use EkoPrintStudio\Services\JsonMetaPersistence;

/**
 * Phase 1 driver — encapsulates current WordPress meta / transient persistence.
 *
 * No format change, no migration, no filesystem. JSON meta writes still go
 * through {@see JsonMetaPersistence} (ADR-0002).
 *
 * Errors are normalized to {@see StorageException} subclasses (Phase 1.2).
 *
 * Supported keys ({@see StorageKeys}):
 * - inline/post/{id}/meta/{meta_key}
 * - inline/transient/{transient_name}
 */
final class InlineDatabaseDriver implements StorageDriver {
	public function id(): string {
		return StorageConfig::DRIVER_INLINE;
	}

	public function create(string $key, mixed $value): void {
		$this->write($key, $value);
	}

	public function read(string $key): mixed {
		$loc = $this->parse($key);
		if ($loc === null) {
			return null;
		}
		if ($loc['kind'] === 'post_meta') {
			$raw = get_post_meta($loc['post_id'], $loc['meta_key'], true);
			if ($raw === '' || $raw === null) {
				return null;
			}
			if ($loc['meta_key'] === '_eko_session_record') {
				$decoded = json_decode((string) $raw, true);
				return is_array($decoded) ? $decoded : null;
			}
			return is_string($raw) ? $raw : (string) $raw;
		}
		if ($loc['kind'] === 'transient') {
			$hit = get_transient($loc['name']);
			return is_string($hit) && $hit !== '' ? $hit : null;
		}
		return null;
	}

	public function update(string $key, mixed $value): void {
		$this->write($key, $value);
	}

	public function delete(string $key): void {
		$loc = $this->parse($key);
		if ($loc === null) {
			return;
		}
		if ($loc['kind'] === 'post_meta') {
			delete_post_meta($loc['post_id'], $loc['meta_key']);
			return;
		}
		if ($loc['kind'] === 'transient') {
			delete_transient($loc['name']);
		}
	}

	public function exists(string $key): bool {
		$loc = $this->parse($key);
		if ($loc === null) {
			return false;
		}
		if ($loc['kind'] === 'post_meta') {
			$raw = get_post_meta($loc['post_id'], $loc['meta_key'], true);
			return $raw !== '' && $raw !== null;
		}
		if ($loc['kind'] === 'transient') {
			$hit = get_transient($loc['name']);
			return is_string($hit) && $hit !== '';
		}
		return false;
	}

	public function resolve(string $key): ?string {
		unset($key);
		return null;
	}

	/**
	 * @param mixed $value
	 */
	private function write(string $key, mixed $value): void {
		$loc = $this->parse($key);
		if ($loc === null) {
			throw new StorageWriteException('InlineDatabaseDriver: unsupported key "' . $key . '"');
		}
		if ($loc['kind'] === 'post_meta') {
			if ($loc['meta_key'] === '_eko_session_document') {
				if (!is_string($value)) {
					throw new StorageWriteException('InlineDatabaseDriver: document meta requires JSON string');
				}
				try {
					JsonMetaPersistence::persist_post_meta_string($loc['post_id'], $loc['meta_key'], $value);
				} catch (\Throwable $e) {
					throw new StorageWriteException($e->getMessage(), 0, $e);
				}
				return;
			}
			if ($loc['meta_key'] === '_eko_session_record') {
				if (!is_array($value)) {
					throw new StorageWriteException('InlineDatabaseDriver: session record requires array');
				}
				try {
					JsonMetaPersistence::persist_post_meta($loc['post_id'], $loc['meta_key'], $value);
				} catch (\Throwable $e) {
					throw new StorageWriteException($e->getMessage(), 0, $e);
				}
				return;
			}
			throw new StorageWriteException(
				'InlineDatabaseDriver: JSON meta key not allowed without JsonMetaPersistence path — ' . $loc['meta_key']
			);
		}
		if ($loc['kind'] === 'transient') {
			if (!is_string($value)) {
				throw new StorageWriteException('InlineDatabaseDriver: transient value must be string');
			}
			set_transient($loc['name'], $value, 7 * DAY_IN_SECONDS);
		}
	}

	/**
	 * @return array{kind: 'post_meta', post_id: int, meta_key: string}|array{kind: 'transient', name: string}|null
	 */
	private function parse(string $key): ?array {
		StorageObjectKey::assert_relative($key);
		if (preg_match('#^inline/post/(\d+)/meta/([a-zA-Z0-9_]+)$#', $key, $m)) {
			return [
				'kind'     => 'post_meta',
				'post_id'  => (int) $m[1],
				'meta_key' => $m[2],
			];
		}
		if (preg_match('#^inline/transient/([a-zA-Z0-9_]+)$#', $key, $m)) {
			return [
				'kind' => 'transient',
				'name' => $m[1],
			];
		}
		return null;
	}
}
