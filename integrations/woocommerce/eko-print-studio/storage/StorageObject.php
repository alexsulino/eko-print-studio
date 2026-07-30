<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Storage object contract (ADR-0006 Phase 1.2).
 *
 * Domain and future drivers share this shape. Phase 1 InlineDatabaseDriver still
 * stores raw meta/transient payloads; this DTO is the stable façade for Phase 2+.
 *
 * @phpstan-type StorageMetadata array<string, mixed>
 */
final class StorageObject {
	public string $id;
	public string $type;
	/** Relative immutable object key — never an absolute filesystem path. */
	public string $object_key;
	/** @var array<string, mixed> */
	public array $metadata;
	public ?string $created_at;
	public ?string $updated_at;
	/** Optional payload bytes/string/array — driver-specific; not required for index rows. */
	public mixed $payload;

	/**
	 * @param array<string, mixed> $metadata
	 */
	public function __construct(
		string $id,
		string $type,
		string $object_key,
		array $metadata = [],
		?string $created_at = null,
		?string $updated_at = null,
		mixed $payload = null
	) {
		if ($id === '' || $object_key === '') {
			throw new StorageException('StorageObject requires non-empty id and object_key');
		}
		if (!StorageObjectType::is_valid($type)) {
			throw new StorageException('StorageObject: invalid type "' . $type . '"');
		}
		$this->id = $id;
		$this->type = $type;
		$this->object_key = $object_key;
		$this->metadata = $metadata;
		$this->created_at = $created_at;
		$this->updated_at = $updated_at;
		$this->payload = $payload;
	}

	/**
	 * @return array{
	 *   id: string,
	 *   type: string,
	 *   objectKey: string,
	 *   metadata: array<string, mixed>,
	 *   createdAt: ?string,
	 *   updatedAt: ?string
	 * }
	 */
	public function to_array(): array {
		return [
			'id'         => $this->id,
			'type'       => $this->type,
			'objectKey'  => $this->object_key,
			'metadata'   => $this->metadata,
			'createdAt'  => $this->created_at,
			'updatedAt'  => $this->updated_at,
		];
	}

	/**
	 * Updates must preserve object_key (ADR-0006 immutability).
	 *
	 * @param array<string, mixed> $metadata
	 */
	public function with_metadata(array $metadata, ?string $updated_at = null): self {
		return new self(
			$this->id,
			$this->type,
			$this->object_key,
			$metadata,
			$this->created_at,
			$updated_at ?? gmdate('c'),
			$this->payload
		);
	}
}
