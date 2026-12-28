<?php

use App\Http\Middleware\EnsureUserIsAdmin;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias(['admin' => EnsureUserIsAdmin::class]);
        $middleware->redirectUsersTo(fn (Request $request) => route($request->user()->is_admin ? 'admin.overview' : 'play'));
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // The game client always gets {status, message}, whatever went wrong.
        $exceptions->render(function (Throwable $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }

            [$status, $message] = match (true) {
                $e instanceof AuthenticationException => [401, 'Not authenticated.'],
                $e instanceof ValidationException => [422, $e->validator->errors()->first()],
                $e instanceof HttpExceptionInterface => [$e->getStatusCode(), match ($e->getStatusCode()) {
                    419 => 'Your session expired. Reload the page to continue.',
                    429 => 'Too many requests. Wait a moment and try again.',
                    default => 'That request is not available.',
                }],
                default => [500, 'Something went wrong. Please try again.'],
            };

            return response()->json(['status' => 'error', 'message' => $message], $status);
        });
    })->create();
