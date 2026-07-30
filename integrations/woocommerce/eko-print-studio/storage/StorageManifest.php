<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Structural support for entity manifest.json (ADR-0006 §10 / Phase 2.1).
 *
 * Does not migrate legacy meta blobs. Integrity fields are optional until
 * production activation writes them for new objects only.
 */
final class StorageManifest {
	public const SCHEMA = 'eko.storage.manifest/1';
	public const FILENAME = 'manifest.json';
	public const SCHEMA_VERSION = 1;

	/**
	 * @param array<string, string> $artifacts
	 * @param array<string, mixed>|null $integrity Optional StorageIntegrity::build_record fragment
	 * @return array<string, mixed>
	 */
	public static function build(
		string $entity_kind,
		string $entity_id,
		string $customer_id,
		string $tenant_id,
		array $artifacts = [],
		int $revision = 1,
		?array $integrity = null
	): array {
		$default_artifacts = [
			'design'    => 'design.json',
			'preview'   => 'preview.png',
			'assets'    => 'assets/',
			'generated' => 'generated/',
			'exports'   => 'exports/',
		];
		$now = gmdate('c');
		$out = [
			'schema'         => self::SCHEMA,
			'schemaVersion'  => self::SCHEMA_VERSION,
			'entityKind'     => $entity_kind,
			'entityId'       => $entity_id,
			'customerId'     => $customer_id,
			'tenantId'       => $tenant_id,
			'revision'       => $revision,
			'artifacts'      => $artifacts !== [] ? $artifacts : $default_artifacts,
			'createdAt'      => $now,
			'updatedAt'      => $now,
		];
		if ($integrity !== null) {
			$out['integrity'] = $integrity;
			// Flat convenience fields (Phase 2.1 contract example).
			$out['objectKey'] = $integrity['objectKey'] ?? null;
			$out['size'] = $integrity['size'] ?? null;
			$out['checksum'] = $integrity['checksum'] ?? null;
		}
		return $out;
	}

	/**
	 * @param array<string, mixed> $manifest
	 * @throws StorageWriteException When JSON is not an object/array payload
	 */
	public static function decode(string $json): array {
		$decoded = json_decode($json, true);
		if (!is_array($decoded)) {
			throw (new StorageWriteException('StorageManifest: invalid JSON object'))
				->contextualize('manifest.decode');
		}
		return $decoded;
	}

	/**
	 * @param array<string, mixed> $manifest
	 */
	public static function encode(array $manifest): string {
		$json = null;
		if (function_exists('wp_json_encode')) {
			$json = wp_json_encode($manifest);
		}
		if (!is_string($json) || $json === '') {
			$json = json_encode($manifest, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
		}
		if (!is_string($json) || $json === '') {
			throw (new StorageWriteException('StorageManifest: encode failed'))
				->contextualize('manifest.encode');
		}
		return $json;
	}
}
