<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/**
 * Internal storage health report (ADR-0006 Phase 2.1).
 *
 * Not exposed in admin UI — infrastructure / diagnostics only.
 *
 * @phpstan-type HealthCheck array{name: string, ok: bool, detail?: string}
 */
final class StorageHealthReport {
	public bool $ok;
	public string $driver_id;
	/** @var list<array{name: string, ok: bool, detail?: string}> */
	public array $checks;
	public string $checked_at;

	/**
	 * @param list<array{name: string, ok: bool, detail?: string}> $checks
	 */
	public function __construct(bool $ok, string $driver_id, array $checks) {
		$this->ok = $ok;
		$this->driver_id = $driver_id;
		$this->checks = $checks;
		$this->checked_at = gmdate('c');
	}

	/**
	 * @return array{ok: bool, driverId: string, checkedAt: string, checks: list<array{name: string, ok: bool, detail?: string}>}
	 */
	public function to_array(): array {
		return [
			'ok'        => $this->ok,
			'driverId'  => $this->driver_id,
			'checkedAt' => $this->checked_at,
			'checks'    => $this->checks,
		];
	}
}
