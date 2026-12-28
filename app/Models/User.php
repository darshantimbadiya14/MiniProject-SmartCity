<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;

class User extends Authenticatable
{
    use HasFactory;

    public const UPDATED_AT = null;

    /** Passwords live in the game's original `password_hash` column. */
    protected $authPasswordName = 'password_hash';

    /** The game has no "remember me", so there is no token column. */
    protected $rememberTokenName = '';

    // is_admin is left out on purpose: it is only ever set explicitly.
    protected $fillable = ['name', 'email', 'password_hash'];

    protected $hidden = ['password_hash'];

    protected function casts(): array
    {
        return ['password_hash' => 'hashed', 'is_admin' => 'boolean'];
    }

    public function city(): HasOne
    {
        return $this->hasOne(City::class);
    }
}
