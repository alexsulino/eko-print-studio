<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Pure path layout — IDs → relative object_key (ADR-0006).
 *
 * Never encodes customer names, product titles, or slugs.
 */
final class PathLayout {
	public static function tenant_prefix(string $tenant_id): string {
		return 'tenants/' . self::segment('tenant', $tenant_id);
	}

	public static function customer_prefix(string $tenant_id, string $customer_id): string {
		return self::tenant_prefix($tenant_id) . '/customers/' . self::segment('customer', $customer_id);
	}

	public static function template_root(string $tenant_id, string $customer_id, string $template_id): string {
		return self::customer_prefix($tenant_id, $customer_id)
			. '/templates/' . self::segment('tpl', $template_id);
	}

	public static function customization_root(string $tenant_id, string $customer_id, string $customization_id): string {
		return self::customer_prefix($tenant_id, $customer_id)
			. '/customizations/' . self::segment('cust', $customization_id);
	}

	/**
	 * Normalize an opaque id into a stable directory segment.
	 * Accepts ids that already include a known prefix.
	 */
	public static function segment(string $prefix, string $id): string {
		$id = trim($id);
		if ($id === '' || preg_match('/\s/', $id) || str_contains($id, '/') || str_contains($id, '\\') || str_contains($id, '..')) {
			throw new StorageException('PathLayout: invalid id for prefix ' . $prefix);
		}
		StorageObjectKey::assert_relative($id);
		$known = ['tenant_', 'customer_', 'tpl_', 'template_', 'cust_', 'asset_'];
		foreach ($known as $p) {
			if (str_starts_with($id, $p)) {
				return $id;
			}
		}
		return $prefix . '_' . $id;
	}
}
