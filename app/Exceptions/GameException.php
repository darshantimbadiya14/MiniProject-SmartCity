<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** A move the rules of the game do not allow. The message is shown to the player. */
class GameException extends RuntimeException
{
    public function __construct(string $message, private readonly int $status = 422)
    {
        parent::__construct($message);
    }

    public function report(): bool
    {
        return true; // Expected during play, so there is nothing to log.
    }

    public function render(): JsonResponse
    {
        return response()->json(['status' => 'error', 'message' => $this->getMessage()], $this->status);
    }
}
