<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GameConfig extends Model
{
    /** Used when a row is missing from the table. */
    public const DEFAULTS = [
        'starting_budget' => '50000',
        'grid_size' => '20',
        'starting_unlock_radius' => '2',
        'tile_unlock_cost' => '500',
        'tick_interval_seconds' => '60',
        'tax_rate' => '0.10',
        'happiness_base' => '50',
    ];

    public $timestamps = false;

    public $incrementing = false;

    protected $table = 'game_config';

    protected $primaryKey = 'config_key';

    protected $keyType = 'string';

    protected $fillable = ['config_key', 'config_value'];

    /** @return array<string, string> */
    public static function values(): array
    {
        return array_merge(self::DEFAULTS, self::query()->pluck('config_value', 'config_key')->all());
    }
}
