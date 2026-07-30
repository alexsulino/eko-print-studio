<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/** Create/update conflict (e.g. unexpected existing object, lock held). */
final class StorageConflictException extends StorageException {
}
