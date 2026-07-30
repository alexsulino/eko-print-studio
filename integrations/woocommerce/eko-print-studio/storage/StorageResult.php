<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Driver-agnostic operation result (ADR-0006 Phase 1.2).
 *
 * Existing StorageManager::read/create/… keep legacy signatures for SessionRepository.
 * New code and Phase 2 drivers should prefer {@see StorageManager::execute}-style helpers
 * that return StorageResult.
 */
final class StorageResult {
	public string $status;
	public mixed $value;
	public ?string $message;
	public ?string $object_key;
	public ?StorageException $error;

	private function __construct(
		string $status,
		mixed $value = null,
		?string $message = null,
		?string $object_key = null,
		?StorageException $error = null
	) {
		if (!StorageResultStatus::is_valid($status)) {
			throw new StorageException('StorageResult: invalid status "' . $status . '"');
		}
		$this->status = $status;
		$this->value = $value;
		$this->message = $message;
		$this->object_key = $object_key;
		$this->error = $error;
	}

	public static function success(mixed $value = null, ?string $object_key = null): self {
		return new self(StorageResultStatus::SUCCESS, $value, null, $object_key, null);
	}

	public static function not_found(string $object_key, string $message = 'Not found'): self {
		return new self(
			StorageResultStatus::NOT_FOUND,
			null,
			$message,
			$object_key,
			new StorageNotFoundException($message)
		);
	}

	public static function conflict(string $object_key, string $message = 'Conflict'): self {
		return new self(
			StorageResultStatus::CONFLICT,
			null,
			$message,
			$object_key,
			new StorageConflictException($message)
		);
	}

	public static function failure(string $message, ?string $object_key = null, ?\Throwable $cause = null): self {
		$error = $cause instanceof StorageException
			? $cause
			: new StorageWriteException($message, 0, $cause);
		return new self(StorageResultStatus::FAILURE, null, $message, $object_key, $error);
	}

	public function ok(): bool {
		return $this->status === StorageResultStatus::SUCCESS;
	}

	/**
	 * @throws StorageException
	 */
	public function unwrap(): mixed {
		if ($this->ok()) {
			return $this->value;
		}
		if ($this->error instanceof StorageException) {
			throw $this->error;
		}
		throw new StorageException($this->message ?? 'Storage operation failed');
	}
}
