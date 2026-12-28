<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

class LoginController extends Controller
{
    public function show(Request $request): View|RedirectResponse
    {
        return $request->user()?->is_admin ? redirect()->route('admin.overview') : view('admin.login');
    }

    public function login(Request $request): RedirectResponse
    {
        $input = $request->validate([
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string'],
        ]);

        // One message for every failure, so this cannot reveal who is an admin.
        if (! Auth::attempt($input + ['is_admin' => true])) {
            throw ValidationException::withMessages(['email' => 'Invalid email or password.']);
        }

        $request->session()->regenerate();

        return redirect()->route('admin.overview');
    }
}
