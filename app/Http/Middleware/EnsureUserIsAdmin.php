<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserIsAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user()?->is_admin) {
            return $next($request);
        }

        return redirect()->route('admin.login')->with('problem', $request->user()
            ? 'That account does not have admin access.'
            : 'Please sign in with an admin account to continue.');
    }
}
