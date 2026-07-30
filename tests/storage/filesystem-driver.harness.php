<?php
/**
 * CLI harness for FilesystemDriver (no WordPress).
 * Usage: php tests/storage/filesystem-driver.harness.php
 * Exit 0 + JSON { ok: true, cases: [...] } on success.
 */
declare(strict_types=1);

$storageDir = dirname(__DIR__, 2) . '/integrations/woocommerce/eko-print-studio/storage';

$files = [
	'StorageException.php',
	'StorageNotFoundException.php',
	'StorageAccessDeniedException.php',
	'StorageConflictException.php',
	'StorageWriteException.php',
	'StorageResultStatus.php',
	'StorageResult.php',
	'StorageObjectType.php',
	'StorageObject.php',
	'StorageLifecycle.php',
	'StorageObjectKey.php',
	'StorageConfig.php',
	'StorageManifest.php',
	'PathLayout.php',
	'FilesystemAdapter.php',
	'LocalFilesystemAdapter.php',
	'StorageDriver.php',
	'FilesystemDriver.php',
];

foreach ($files as $f) {
	require_once $storageDir . '/' . $f;
}

use EkoPrintStudio\Storage\FilesystemDriver;
use EkoPrintStudio\Storage\LocalFilesystemAdapter;
use EkoPrintStudio\Storage\PathLayout;
use EkoPrintStudio\Storage\StorageAccessDeniedException;
use EkoPrintStudio\Storage\StorageConflictException;
use EkoPrintStudio\Storage\StorageException;
use EkoPrintStudio\Storage\StorageNotFoundException;
use EkoPrintStudio\Storage\StorageObject;
use EkoPrintStudio\Storage\StorageObjectKey;
use EkoPrintStudio\Storage\StorageObjectType;
use EkoPrintStudio\Storage\StorageResult;
use EkoPrintStudio\Storage\StorageResultStatus;

$cases = [];
$tmp = sys_get_temp_dir() . '/eko-fs-driver-' . bin2hex(random_bytes(4));
@mkdir($tmp, 0755, true);

function pass(array &$cases, string $name): void {
	$cases[] = ['name' => $name, 'ok' => true];
}

function fail_case(array &$cases, string $name, string $msg): void {
	$cases[] = ['name' => $name, 'ok' => false, 'error' => $msg];
}

try {
	$adapter = new LocalFilesystemAdapter($tmp);
	$driver = new FilesystemDriver($adapter);

	$key = PathLayout::customization_root('tenant_000001', 'customer_a3f91c02', 'cust_9c8e18d1') . '/design.json';

	// create
	$driver->create($key, ['hello' => 'world']);
	pass($cases, 'create');

	// read
	$read = $driver->read($key);
	if (!is_array($read) || ($read['hello'] ?? null) !== 'world') {
		fail_case($cases, 'read', 'unexpected payload');
	} else {
		pass($cases, 'read');
	}

	// update preserves key
	$driver->update($key, ['hello' => 'updated']);
	$read2 = $driver->read($key);
	if (!is_array($read2) || ($read2['hello'] ?? null) !== 'updated') {
		fail_case($cases, 'update', 'payload not updated');
	} else {
		pass($cases, 'update');
	}
	if (!$driver->exists($key)) {
		fail_case($cases, 'object_key_immutable', 'key missing after update');
	} else {
		pass($cases, 'object_key_immutable');
	}

	// conflict on create
	try {
		$driver->create($key, ['x' => 1]);
		fail_case($cases, 'conflict', 'expected StorageConflictException');
	} catch (StorageConflictException $e) {
		pass($cases, 'conflict');
	}

	// not found update
	$missing = PathLayout::customization_root('tenant_000001', 'customer_a3f91c02', 'cust_missing') . '/design.json';
	try {
		$driver->update($missing, ['x' => 1]);
		fail_case($cases, 'not_found', 'expected StorageNotFoundException');
	} catch (StorageNotFoundException $e) {
		pass($cases, 'not_found');
	}

	// path invalid
	try {
		StorageObjectKey::assert_relative('../etc/passwd');
		fail_case($cases, 'path_invalid', 'expected exception');
	} catch (StorageException $e) {
		pass($cases, 'path_invalid');
	}

	try {
		$adapter->resolve_absolute('tenants/../../outside.txt');
		fail_case($cases, 'path_escape', 'expected escape denial');
	} catch (StorageException $e) {
		pass($cases, 'path_escape');
	}

	// delete
	$driver->delete($key);
	if ($driver->exists($key) || $driver->read($key) !== null) {
		fail_case($cases, 'delete', 'object still present');
	} else {
		pass($cases, 'delete');
	}

	// entity root + manifest
	$root = $driver->ensure_entity_root('tenant_000001', 'customer_a3f91c02', StorageObjectType::CUSTOMIZATION, 'cust_9c8e18d1');
	if (!$adapter->exists($root . '/manifest.json') || !$adapter->is_dir($root . '/assets')) {
		fail_case($cases, 'manifest_layout', 'missing manifest or assets');
	} else {
		pass($cases, 'manifest_layout');
	}

	// normalized result helper
	$res = StorageResult::not_found('a/b');
	if ($res->status !== StorageResultStatus::NOT_FOUND || $res->ok()) {
		fail_case($cases, 'normalized_error', 'bad StorageResult');
	} else {
		pass($cases, 'normalized_error');
	}

	// StorageObject preserves key on with_metadata
	$obj = new StorageObject('id1', StorageObjectType::DOCUMENT, $key, []);
	$obj2 = $obj->with_metadata(['a' => 1]);
	if ($obj2->object_key !== $obj->object_key) {
		fail_case($cases, 'storage_object_key', 'object_key changed');
	} else {
		pass($cases, 'storage_object_key');
	}

} catch (Throwable $e) {
	fwrite(STDERR, $e->getMessage() . "\n" . $e->getTraceAsString());
	exit(1);
}

// cleanup recursive
$it = new RecursiveIteratorIterator(
	new RecursiveDirectoryIterator($tmp, FilesystemIterator::SKIP_DOTS),
	RecursiveIteratorIterator::CHILD_FIRST
);
foreach ($it as $file) {
	$path = $file->getPathname();
	$file->isDir() ? @rmdir($path) : @unlink($path);
}
@rmdir($tmp);

$failed = array_values(array_filter($cases, static fn ($c) => empty($c['ok'])));
$out = [
	'ok' => $failed === [],
	'cases' => $cases,
	'failed' => $failed,
];
echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n";
exit($failed === [] ? 0 : 1);
