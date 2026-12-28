<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\CityService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

class AuthController extends Controller
{
    public function showLogin(): View
    {
        return view('auth.login');
    }

    public function login(Request $request): RedirectResponse
    {
        $input = $request->validate([
            'email' => ['required', 'string', 'email'],
            'password' => ['required', 'string'],
        ]);

        if (! Auth::attempt(['email' => $input['email'], 'password' => $input['password']])) {
            throw ValidationException::withMessages(['email' => 'Invalid email or password.']);
        }

        $request->session()->regenerate();

        // Admins belong in the control room, not in an accidental empty city.
        return $request->user()->is_admin
            ? redirect()->route('admin.overview')
            : redirect()->intended(route('play'));
    }

    public function showRegister(): View
    {
        return view('auth.register');
    }

    public function register(Request $request, CityService $cities): RedirectResponse
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'city_name' => ['nullable', 'string', 'max:100'],
            'email' => ['required', 'string', 'email', 'max:150', 'unique:users,email'],
            'password' => ['required', 'string', 'min:6'],
        ], ['email.unique' => 'This email is already registered.']);

        $user = User::create([
            'name' => $input['name'],
            'email' => $input['email'],
            'password_hash' => $input['password'],
        ]);

        $cities->found($user, $input['city_name'] ?? 'My City');

        Auth::login($user);
        $request->session()->regenerate();

        return redirect()->route('play');
    }

    public function logout(Request $request): RedirectResponse
    {
        $wasAdmin = (bool) $request->user()?->is_admin;

        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route($wasAdmin ? 'admin.login' : 'login')->with('notice', 'You have been signed out.');
    }
}
