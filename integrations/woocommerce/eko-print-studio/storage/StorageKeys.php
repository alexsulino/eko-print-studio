<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Relative / opaque storage keys for the InlineDatabaseDriver (ADR-0006).
 *
 * Keys are logical locators — not absolute filesystem paths.
 * Format is driver-specific encoding of existing WP meta / transient locations.
 *
 * Immutability: once a session/document is bound to a key, that object_key must
 * not change because of customer name, product title, slug, or date changes.
 */
final class StorageKeys {
	public static function session_record(int $post_id): string {
		return 'inline/post/' . $post_id . '/meta/_eko_session_record';
	}

	public static function session_document(int $post_id): string {
		return 'inline/post/' . $post_id . '/meta/_eko_session_document';
	}

	/**
	 * Secondary document store (7-day transient) — same medium as today.
	 */
	public static function document_transient(string $document_id): string {
		$document_id = sanitize_text_field($document_id);
		return 'inline/transient/eko_ps_doc_' . md5($document_id);
	}
}
