<?php

namespace App\Game;

/**
 * Building upgrade levels: the single source of truth for how a level scales
 * price, income, upkeep, housing and happiness.
 *
 * Roads are deliberately not upgradeable. Their progression is the 2/4/6-lane
 * variants in the build menu.
 */
final class Levels
{
    public const MAX = 3;

    /** Income rises faster than upkeep, so an upgrade pays for itself. */
    private const INCOME = [1 => 1.0, 2 => 1.8, 3 => 3.0];

    private const UPKEEP = [1 => 1.0, 2 => 1.5, 3 => 2.2];

    private const CAPACITY = [1 => 1.0, 2 => 2.0, 3 => 3.2];

    private const HAPPINESS = [1 => 1.0, 2 => 1.4, 3 => 1.8];

    /** Cost of reaching a level, as a multiple of the base cost. */
    private const UPGRADE_COST = [2 => 1.6, 3 => 2.8];

    public static function clamp(int $level): int
    {
        return max(1, min(self::MAX, $level));
    }

    public static function isUpgradable(string $category): bool
    {
        return $category !== 'road';
    }

    public static function income(float $base, int $level): float
    {
        return $base * self::INCOME[self::clamp($level)];
    }

    public static function upkeep(float $base, int $level): float
    {
        return $base * self::UPKEEP[self::clamp($level)];
    }

    public static function capacity(int $base, int $level): int
    {
        return (int) round($base * self::CAPACITY[self::clamp($level)]);
    }

    /** Rounded away from zero so a negative effect also grows with level. */
    public static function happiness(int $base, int $level): int
    {
        $scaled = $base * self::HAPPINESS[self::clamp($level)];

        return (int) ($scaled < 0 ? floor($scaled) : ceil($scaled));
    }

    /** Price of the next level, or null at the maximum. */
    public static function upgradeCost(float $base, int $currentLevel): ?float
    {
        $target = self::clamp($currentLevel) + 1;

        return $target > self::MAX ? null : round($base * self::UPGRADE_COST[$target], 2);
    }

    /** Placement cost plus every upgrade since, so demolishing breaks even. */
    public static function refund(float $base, int $currentLevel): float
    {
        $refund = $base;

        for ($level = 2; $level <= self::clamp($currentLevel); $level++) {
            $refund += $base * self::UPGRADE_COST[$level];
        }

        return round($refund, 2);
    }
}
