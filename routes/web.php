<?php

use App\Http\Controllers\AccountController;
use App\Http\Controllers\Admin\AdminController;
use App\Http\Controllers\Admin\LoginController;
use App\Http\Controllers\Api\BuildController;
use App\Http\Controllers\Api\CityController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\HomeController;
use App\Http\Controllers\PlayController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/', HomeController::class)->name('home');

Route::middleware('guest')->group(function () {
    Route::get('login', [AuthController::class, 'showLogin'])->name('login');
    Route::get('register', [AuthController::class, 'showRegister'])->name('register');
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('register', [AuthController::class, 'register'])->middleware('throttle:10,1');
});

Route::middleware('auth')->group(function () {
    Route::post('logout', [AuthController::class, 'logout'])->name('logout');
    Route::get('play', [PlayController::class, 'play'])->name('play');
    Route::get('leaderboard', [PlayController::class, 'leaderboard'])->name('leaderboard');
    Route::get('account', [AccountController::class, 'show'])->name('account');
    Route::put('account/profile', [AccountController::class, 'updateProfile'])->name('account.profile');
    Route::put('account/password', [AccountController::class, 'updatePassword'])
        ->middleware('throttle:10,1')->name('account.password');

    // Used by the game client. These share the site's session and CSRF protection.
    Route::prefix('api')->name('api.')->group(function () {
        Route::get('city', [CityController::class, 'show'])->name('city');
        Route::patch('city', [CityController::class, 'update']);
        Route::get('building-types', [CityController::class, 'buildingTypes']);
        Route::get('leaderboard', [CityController::class, 'leaderboard']);

        Route::post('buildings', [BuildController::class, 'place']);
        Route::post('buildings/upgrade', [BuildController::class, 'upgrade']);
        Route::post('buildings/demolish', [BuildController::class, 'demolish']);
        Route::post('land', [BuildController::class, 'unlock']);
        Route::post('area/roads', [BuildController::class, 'paveArea']);
        Route::post('area/demolish', [BuildController::class, 'demolishArea']);
        Route::post('area/land', [BuildController::class, 'unlockArea']);
    });
});

Route::prefix('admin')->name('admin.')->group(function () {
    Route::get('login', [LoginController::class, 'show'])->name('login');
    Route::post('login', [LoginController::class, 'login'])->middleware('throttle:10,1');

    Route::middleware('admin')->controller(AdminController::class)->group(function () {
        Route::get('/', 'overview')->name('overview');
        Route::get('users', 'users')->name('users');
        Route::get('users/{user}', 'user')->name('user');
        Route::put('users/{user}/role', 'updateRole')->name('user.role');
        Route::delete('users/{user}', 'destroyUser')->name('user.destroy');
        Route::get('cities', 'cities')->name('cities');
        Route::get('cities/{city}', 'city')->name('city');
        Route::get('buildings', 'buildings')->name('buildings');
        Route::put('buildings/{type}', 'updateBuilding')->name('building.update');
        Route::get('settings', 'settings')->name('settings');
        Route::put('settings', 'updateSettings')->name('settings.update');
    });
});

// Addresses from before the move to Laravel, so old bookmarks still work.
Route::get('game.php', fn (Request $request) => redirect()->route(match ($request->query('auth')) {
    'login' => 'login',
    'register' => 'register',
    default => 'play',
}));
Route::redirect('admin/index.php', '/admin');
Route::redirect('admin/dashboard.php', '/admin');
Route::redirect('admin/login.php', '/admin/login');
Route::redirect('admin/users.php', '/admin/users');
Route::redirect('admin/cities.php', '/admin/cities');
Route::redirect('admin/building-types.php', '/admin/buildings');
Route::redirect('admin/config.php', '/admin/settings');
