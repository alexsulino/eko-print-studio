<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Sole entry point for Storage v2 object operations (ADR-0006).
 *
 * Delegates to the injected {@see StorageDriver}. Must not know WordPress meta,
 * filesystem paths, uploads, or database APIs.
 *
 * Legacy void/mixed methods remain for SessionRepository (Phase 1 wiring).
 * Prefer {@see try_read} / {@see try_write} / {@see try_delete} for new code —
 * they return {@see StorageResult} and never leak driver-specific errors.
 */
final class StorageManager {
	private static ?self $instance = null;

	private StorageDriver $driver;

	public function __construct(StorageDriver $driver) {
		$this->driver = $driver;
	}

	public static function instance(): self {
		return self::$instance ??= new self(StorageDriverFactory::create());
	}

	/** Test / bootstrap hook — pass null to clear the singleton. */
	public static function set_instance(?self $manager): void {
		self::$instance = $manager;
	}

	public function driver_id(): string {
		return $this->driver->id();
	}

	/**
	 * @param mixed $value
	 */
	public function create(string $key, mixed $value): void {
		StorageObjectKey::assert_relative($key);
		$this->driver->create($key, $value);
	}

	/**
	 * @return mixed|null
	 */
	public function read(string $key): mixed {
		StorageObjectKey::assert_relative($key);
		return $this->driver->read($key);
	}

	/**
	 * @param mixed $value
	 */
	public function update(string $key, mixed $value): void {
		StorageObjectKey::assert_relative($key);
		$this->driver->update($key, $value);
	}

	public function delete(string $key): void {
		StorageObjectKey::assert_relative($key);
		$this->driver->delete($key);
	}

	public function exists(string $key): bool {
		StorageObjectKey::assert_relative($key);
		return $this->driver->exists($key);
	}

	public function resolve(string $key): ?string {
		StorageObjectKey::assert_relative($key);
		return $this->driver->resolve($key);
	}

	/** Contract-oriented read — normalized {@see StorageResult}. */
	public function try_read(string $key): StorageResult {
		try {
			StorageObjectKey::assert_relative($key);
			$value = $this->driver->read($key);
			if ($value === null) {
				return StorageResult::not_found($key);
			}
			return StorageResult::success($value, $key);
		} catch (StorageException $e) {
			return StorageResult::failure($e->getMessage(), $key, $e);
		} catch (\Throwable $e) {
			return StorageResult::failure($e->getMessage(), $key, $e);
		}
	}

	/**
	 * Contract-oriented create (fails with conflict semantics left to driver).
	 *
	 * @param mixed $value
	 */
	public function try_create(string $key, mixed $value): StorageResult {
		try {
			StorageObjectKey::assert_relative($key);
			$this->driver->create($key, $value);
			return StorageResult::success($value, $key);
		} catch (StorageConflictException $e) {
			return StorageResult::conflict($key, $e->getMessage());
		} catch (StorageException $e) {
			return StorageResult::failure($e->getMessage(), $key, $e);
		} catch (\Throwable $e) {
			return StorageResult::failure($e->getMessage(), $key, $e);
		}
	}

	/**
	 * Contract-oriented update — must preserve object_key (same $key).
	 *
	 * @param mixed $value
	 */
	public function try_update(string $key, mixed $value): StorageResult {
		try {
			StorageObjectKey::assert_relative($key);
			$this->driver->update($key, $value);
			return StorageResult::success($value, $key);
		} catch (StorageException $e) {
			return StorageResult::failure($e->getMessage(), $key, $e);
		} catch (\Throwable $e) {
			return StorageResult::failure($e->getMessage(), $key, $e);
		}
	}

	public function try_delete(string $key): StorageResult {
		try {
			StorageObjectKey::assert_relative($key);
			$this->driver->delete($key);
			return StorageResult::success(null, $key);
		} catch (StorageException $e) {
			return StorageResult::failure($e->getMessage(), $key, $e);
		} catch (\Throwable $e) {
			return StorageResult::failure($e->getMessage(), $key, $e);
		}
	}

	/**
	 * Internal diagnostics (Phase 2.1). No admin UI.
	 *
	 * Inline driver reports ready without filesystem probes.
	 * Filesystem driver probes root + temp read/write.
	 */
	public function health_check(): StorageHealthReport {
		if ($this->driver instanceof FilesystemDriver) {
			return $this->driver->health_check();
		}
		return new StorageHealthReport(true, $this->driver->id(), [
			['name' => 'driver', 'ok' => true, 'detail' => 'inline — no filesystem probe'],
			['name' => 'default_active', 'ok' => $this->driver->id() === StorageConfig::DRIVER_INLINE],
		]);
	}
}
