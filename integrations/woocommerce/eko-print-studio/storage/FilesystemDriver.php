<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Filesystem StorageDriver (ADR-0006 Phase 2 / 2.1 hardening).
 *
 * Default runtime driver remains {@see InlineDatabaseDriver}. Opt-in only.
 *
 * Write pipeline: temporary write → validation → commit → index → cleanup/rollback.
 * resolve() returns opaque eko-fs://{object_key} — never absolute OS paths.
 */
final class FilesystemDriver implements StorageDriver {
	public const INDEX_SUFFIX = '.eko-index.json';
	public const TEMP_SUFFIX_PREFIX = '.eko-tmp-';

	private FilesystemAdapter $adapter;

	public function __construct(?FilesystemAdapter $adapter = null) {
		$this->adapter = $adapter ?? new WordPressFilesystemAdapter();
	}

	public function id(): string {
		return StorageConfig::DRIVER_FILESYSTEM;
	}

	public function adapter_id(): string {
		return $this->adapter instanceof WordPressFilesystemAdapter
			? 'wordpress-fs'
			: ($this->adapter instanceof LocalFilesystemAdapter ? 'local-fs' : 'fs');
	}

	public function create(string $key, mixed $value): void {
		StorageObjectKey::assert_relative($key);
		if ($this->exists($key)) {
			throw (new StorageConflictException('Object already exists'))
				->contextualize('create', $key, $this->adapter_id());
		}
		$this->write_object($key, $value, true);
	}

	public function read(string $key): mixed {
		StorageObjectKey::assert_relative($key);
		try {
			if ($this->adapter->is_dir($key)) {
				$raw = $this->adapter->read(rtrim($key, '/') . '/' . StorageManifest::FILENAME);
				if ($raw === null) {
					return null;
				}
				return StorageManifest::decode($raw);
			}
			$data = $this->adapter->read($key);
			if ($data === null) {
				return null;
			}
			$decoded = json_decode($data, true);
			return json_last_error() === JSON_ERROR_NONE ? $decoded : $data;
		} catch (StorageException $e) {
			throw $e->contextualize('read', $key, $this->adapter_id());
		}
	}

	public function update(string $key, mixed $value): void {
		StorageObjectKey::assert_relative($key);
		if (!$this->exists($key)) {
			throw (new StorageNotFoundException('Cannot update missing object'))
				->contextualize('update', $key, $this->adapter_id());
		}
		$this->write_object($key, $value, false);
	}

	public function delete(string $key): void {
		StorageObjectKey::assert_relative($key);
		try {
			$index = $this->index_sidecar_key($key);
			if ($this->adapter->is_dir($key)) {
				$this->adapter->rmdir_recursive($key);
				return;
			}
			$this->adapter->delete($key);
			if ($this->adapter->exists($index)) {
				$this->adapter->delete($index);
			}
		} catch (StorageException $e) {
			throw $e->contextualize('delete', $key, $this->adapter_id());
		}
	}

	public function exists(string $key): bool {
		StorageObjectKey::assert_relative($key);
		return $this->adapter->exists($key);
	}

	public function resolve(string $key): ?string {
		StorageObjectKey::assert_relative($key);
		if (!$this->exists($key)) {
			return null;
		}
		// Opaque locator — never expose absolute OS paths to business callers.
		return 'eko-fs://' . $key;
	}

	/**
	 * Verify bytes against sidecar integrity record.
	 *
	 * @throws StorageNotFoundException
	 * @throws StorageWriteException When checksum/size mismatch or index missing/invalid
	 */
	public function verify_integrity(string $key): bool {
		StorageObjectKey::assert_relative($key);
		$bytes = $this->adapter->read($key);
		if ($bytes === null) {
			throw (new StorageNotFoundException('Object not found for integrity check'))
				->contextualize('integrity.verify', $key, $this->adapter_id());
		}
		$index_raw = $this->adapter->read($this->index_sidecar_key($key));
		if ($index_raw === null) {
			throw (new StorageWriteException('Integrity index missing'))
				->contextualize('integrity.verify', $key, $this->adapter_id());
		}
		try {
			$index = StorageManifest::decode($index_raw);
		} catch (StorageException $e) {
			throw (new StorageWriteException('Integrity index invalid', 0, $e))
				->contextualize('integrity.verify', $key, $this->adapter_id());
		}
		$record = $index['integrity'] ?? $index;
		if (!is_array($record) || !StorageIntegrity::verify($bytes, $record)) {
			throw (new StorageWriteException('Checksum validation failed'))
				->contextualize('integrity.verify', $key, $this->adapter_id());
		}
		return true;
	}

	/**
	 * Diagnostic probe — does not change production data beyond a temp probe file.
	 */
	public function health_check(): StorageHealthReport {
		$checks = [];
		$adapter = $this->adapter_id();

		try {
			$root = $this->adapter->absolute_root();
			$checks[] = [
				'name'   => 'root_configured',
				'ok'     => $root !== '',
				'detail' => $root !== '' ? 'root present' : 'empty root',
			];
		} catch (\Throwable $e) {
			$checks[] = ['name' => 'root_configured', 'ok' => false, 'detail' => 'root unavailable'];
		}

		$probe_key = '.eko-health/' . gmdate('YmdHis') . '-' . bin2hex(random_bytes(3)) . '.probe';
		$readable = false;
		$writable = false;
		try {
			$this->adapter->write($probe_key, 'eko-health-ok');
			$writable = true;
			$got = $this->adapter->read($probe_key);
			$readable = $got === 'eko-health-ok';
			$this->adapter->delete($probe_key);
			// best-effort cleanup of empty health dir
			try {
				$this->adapter->rmdir_recursive('.eko-health');
			} catch (\Throwable $ignored) {
				unset($ignored);
			}
		} catch (\Throwable $e) {
			$writable = false;
			$readable = false;
		}

		$checks[] = ['name' => 'write_probe', 'ok' => $writable];
		$checks[] = ['name' => 'read_probe', 'ok' => $readable];
		$checks[] = ['name' => 'adapter', 'ok' => true, 'detail' => $adapter];

		$ok = true;
		foreach ($checks as $c) {
			if (empty($c['ok'])) {
				$ok = false;
				break;
			}
		}
		return new StorageHealthReport($ok, $this->id(), $checks);
	}

	/**
	 * Ensure ADR entity directory layout + manifest (structural — no legacy migration).
	 *
	 * @throws StorageException
	 */
	public function ensure_entity_root(
		string $tenant_id,
		string $customer_id,
		string $entity_kind,
		string $entity_id
	): string {
		if ($entity_kind === StorageObjectType::TEMPLATE) {
			$root = PathLayout::template_root($tenant_id, $customer_id, $entity_id);
		} elseif ($entity_kind === StorageObjectType::CUSTOMIZATION) {
			$root = PathLayout::customization_root($tenant_id, $customer_id, $entity_id);
		} else {
			throw (new StorageException('unsupported entity kind'))
				->contextualize('ensure_entity_root', null, $this->adapter_id());
		}

		foreach (['assets', 'generated', 'exports'] as $dir) {
			$this->adapter->mkdir($root . '/' . $dir);
		}

		$manifest_key = $root . '/' . StorageManifest::FILENAME;
		if (!$this->adapter->exists($manifest_key)) {
			$empty = '';
			$integrity = StorageIntegrity::build_record($manifest_key, $empty);
			// Manifest body is the encoded document; integrity describes the file after write —
			// build without circular checksum of final JSON: write then refresh.
			$manifest = StorageManifest::build($entity_kind, $entity_id, $customer_id, $tenant_id);
			$this->write_object($manifest_key, StorageManifest::encode($manifest), true);
			unset($integrity);
		}

		return $root;
	}

	/**
	 * @param mixed $value
	 */
	private function write_object(string $key, mixed $value, bool $is_create): void {
		$tx = new StorageWriteTransaction($key);
		$bytes = $this->encode_value($value);
		$index_key = $this->index_sidecar_key($key);
		$temp_key = $key . self::TEMP_SUFFIX_PREFIX . bin2hex(random_bytes(4));
		$tx->temp_relative = $temp_key;
		$wrote_temp = false;
		$committed = false;

		try {
			// 1) temporary write
			$tx->stage = StorageWriteTransaction::STAGE_TEMP;
			$this->adapter->write($temp_key, $bytes);
			$wrote_temp = true;

			// 2) validation
			$tx->stage = StorageWriteTransaction::STAGE_VALIDATE;
			$verify = $this->adapter->read($temp_key);
			if ($verify !== $bytes) {
				throw (new StorageWriteException('Post-write validation failed'))
					->contextualize($tx->stage, $key, $this->adapter_id());
			}
			$integrity = StorageIntegrity::build_record($key, $bytes);

			// 3) commit (rename temp → final)
			$tx->stage = StorageWriteTransaction::STAGE_COMMIT;
			if ($this->adapter->exists($key)) {
				$this->adapter->delete($key);
			}
			$this->adapter->rename($temp_key, $key);
			$wrote_temp = false;
			$committed = true;
			$tx->committed = true;

			$final = $this->adapter->read($key);
			if ($final !== $bytes || !StorageIntegrity::verify($final, $integrity)) {
				throw (new StorageWriteException('Commit validation failed'))
					->contextualize($tx->stage, $key, $this->adapter_id());
			}

			// 4) index sidecar
			$tx->stage = StorageWriteTransaction::STAGE_INDEX;
			$index = [
				'schema'    => 'eko.storage.index-sidecar/1',
				'objectKey' => $key,
				'driver'    => $this->id(),
				'op'        => $is_create ? StorageLifecycle::CREATE : StorageLifecycle::UPDATE,
				'integrity' => $integrity,
				'size'      => $integrity['size'],
				'checksum'  => $integrity['checksum'],
				'schemaVersion' => StorageIntegrity::SCHEMA_VERSION,
				'createdAt' => $integrity['createdAt'],
				'updatedAt' => $integrity['updatedAt'],
			];
			$index_json = StorageManifest::encode($index);
			$index_temp = $index_key . self::TEMP_SUFFIX_PREFIX . bin2hex(random_bytes(3));
			$this->adapter->write($index_temp, $index_json);
			if ($this->adapter->exists($index_key)) {
				$this->adapter->delete($index_key);
			}
			$this->adapter->rename($index_temp, $index_key);
			$index_verify = $this->adapter->read($index_key);
			if ($index_verify !== $index_json) {
				throw (new StorageWriteException('Index confirmation failed'))
					->contextualize($tx->stage, $key, $this->adapter_id());
			}

			// 5) cleanup (noop when rename already removed temp)
			$tx->stage = StorageWriteTransaction::STAGE_CLEANUP;
		} catch (\Throwable $e) {
			$this->rollback_write($key, $index_key, $temp_key, $wrote_temp, $committed, $is_create);
			if ($e instanceof StorageException) {
				throw $e->contextualize($tx->stage, $key, $this->adapter_id());
			}
			throw (new StorageWriteException($e->getMessage(), 0, $e))
				->contextualize($tx->stage, $key, $this->adapter_id());
		}
	}

	private function rollback_write(
		string $key,
		string $index_key,
		string $temp_key,
		bool $wrote_temp,
		bool $committed,
		bool $is_create
	): void {
		try {
			if ($wrote_temp && $this->adapter->exists($temp_key)) {
				$this->adapter->delete($temp_key);
			}
			// Only auto-delete committed bytes on failed *create* — update rollback of
			// prior content requires dual-buffer (Phase 3+). Cleanup index always if create.
			if ($committed && $is_create) {
				if ($this->adapter->exists($key)) {
					$this->adapter->delete($key);
				}
				if ($this->adapter->exists($index_key)) {
					$this->adapter->delete($index_key);
				}
			}
		} catch (\Throwable $ignored) {
			unset($ignored);
		}
	}

	/**
	 * @param mixed $value
	 */
	private function encode_value(mixed $value): string {
		if (is_string($value)) {
			return $value;
		}
		if (is_array($value)) {
			return StorageManifest::encode($value);
		}
		throw (new StorageWriteException('Value must be string or array'))
			->contextualize('encode', null, $this->adapter_id());
	}

	private function index_sidecar_key(string $object_key): string {
		return $object_key . self::INDEX_SUFFIX;
	}
}
