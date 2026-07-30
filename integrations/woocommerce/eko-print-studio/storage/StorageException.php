<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Base storage error — driver-agnostic (ADR-0006).
 *
 * Carries safe diagnostic context for observability without leaking absolute OS paths.
 */
class StorageException extends \RuntimeException {
	public ?string $operation = null;
	public ?string $object_key = null;
	public ?string $adapter_id = null;

	/**
	 * @return static
	 */
	public function contextualize(
		string $operation,
		?string $object_key = null,
		?string $adapter_id = null
	): self {
		$this->operation = $operation;
		$this->object_key = $object_key;
		$this->adapter_id = $adapter_id;
		return $this;
	}

	/**
	 * @return array{message: string, operation: ?string, objectKey: ?string, adapter: ?string}
	 */
	public function to_safe_array(): array {
		return [
			'message'   => self::sanitize_message($this->getMessage()),
			'operation' => $this->operation,
			'objectKey' => $this->object_key,
			'adapter'   => $this->adapter_id,
		];
	}

	public static function sanitize_message(string $message): string {
		// Strip Windows and POSIX absolute path fragments from diagnostics.
		$message = (string) preg_replace('#[A-Za-z]:[\\\\/][^\s\'"]+#', '[path]', $message);
		$message = (string) preg_replace('#/(?:var|home|Users|tmp|private|mnt)/[^\s\'"]+#', '[path]', $message);
		$message = (string) preg_replace('#file://[^\s\'"]+#', 'eko-fs://[redacted]', $message);
		return $message;
	}

	public function __construct(string $message = '', int $code = 0, ?\Throwable $previous = null) {
		parent::__construct(self::sanitize_message($message), $code, $previous);
	}
}
