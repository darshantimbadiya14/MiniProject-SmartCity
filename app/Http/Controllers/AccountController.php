<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\View\View;

class AccountController extends Controller
{
    public function show(Request $request): View
    {
        return view('account', ['user' => $request->user(), 'city' => $request->user()->city]);
    }

    public function updateProfile(Request $request): RedirectResponse
    {
        $user = $request->user();

        $user->update($request->validateWithBag('profile', [
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'string', 'email', 'max:150', Rule::unique('users')->ignore($user->id)],
        ], ['email.unique' => 'That email is already registered to another account.']));

        return back()->with('notice', 'Profile updated.');
    }

    public function updatePassword(Request $request): RedirectResponse
    {
        $user = $request->user();

        $input = $request->validateWithBag('password', [
            'current_password' => ['required', 'string', function ($attribute, $value, $fail) use ($user) {
                if (! is_string($value) || ! Hash::check($value, $user->password_hash)) {
                    $fail('Your current password is not correct.');
                }
            }],
            'new_password' => ['required', 'string', 'min:6', 'confirmed', 'different:current_password'],
        ], [
            'new_password.confirmed' => 'The two new passwords do not match.',
            'new_password.different' => 'The new password must be different from your current one.',
        ]);

        $user->update(['password_hash' => $input['new_password']]);
        $request->session()->regenerate();

        return back()->with('notice', 'Password changed.');
    }
}
