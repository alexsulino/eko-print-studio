<?php
declare(strict_types=1);

namespace EkoPrintStudio\Storage;

/** Caller is not allowed to access the object (future authz / locks). */
final class StorageAccessDeniedException extends StorageException {
}
