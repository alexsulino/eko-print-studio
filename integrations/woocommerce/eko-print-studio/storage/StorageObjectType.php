<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Logical object kinds for Storage v2 (ADR-0006 Phase 1.2).
 *
 * Contract only — existing WP meta blobs are not migrated to these types yet.
 */
final class StorageObjectType {
	public const TEMPLATE = 'template';
	public const CUSTOMIZATION = 'customization';
	public const DOCUMENT = 'document';
	public const PREVIEW = 'preview';
	public const ASSET = 'asset';
	public const EXPORT = 'export';

	/** @return list<string> */
	public static function all(): array {
		return [
			self::TEMPLATE,
			self::CUSTOMIZATION,
			self::DOCUMENT,
			self::PREVIEW,
			self::ASSET,
			self::EXPORT,
		];
	}

	public static function is_valid(string $type): bool {
		return in_array($type, self::all(), true);
	}
}
