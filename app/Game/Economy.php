<?php

namespace App\Game;

/**
 * City economy, expressed per tick (tick_interval_seconds in game_config).
 *
 *   buildings            -> housing, income, upkeep, happiness
 *   tax rate + happiness -> how much of that housing people want to fill
 *   population           -> tax revenue
 *   income + tax - upkeep -> budget
 *
 * Population moves toward its target a fraction at a time, so raising taxes
 * empties a city gradually and cutting them refills it gradually.
 */
final class Economy
{
    public const TAX_MIN = 0.0;

    public const TAX_MAX = 0.30;

    public const TAX_DEFAULT = 0.10;

    /** At or below this rate there is no attractiveness penalty. */
    private const TAX_NEUTRAL = 0.10;

    /** Taxable output of one resident per tick. */
    public const CITIZEN_OUTPUT = 2.2;

    /** Share of the population gap closed each tick. */
    private const SETTLE_RATE = 0.12;

    /** Most ticks of profit that can accrue while a player is away. */
    public const MAX_OFFLINE_TICKS = 60.0;

    public static function clampTax(float $rate): float
    {
        return round(max(self::TAX_MIN, min(self::TAX_MAX, $rate)), 4);
    }

    public static function targetOccupancy(float $taxRate, int $happiness): float
    {
        $rate = self::clampTax($taxRate);

        $taxAppeal = $rate <= self::TAX_NEUTRAL
            ? 1.0 + (self::TAX_NEUTRAL - $rate) * 1.5
            : 1.0 - ($rate - self::TAX_NEUTRAL) * 3.2;

        $happinessAppeal = 0.4 + max(0, min(100, $happiness)) / 100 * 0.75;

        return max(0.05, min(1.0, max(0.1, min(1.2, $taxAppeal)) * $happinessAppeal));
    }

    public static function targetPopulation(int $capacity, float $taxRate, int $happiness): int
    {
        return $capacity <= 0 ? 0 : (int) round($capacity * self::targetOccupancy($taxRate, $happiness));
    }

    /** Exponential approach, so several elapsed ticks compound correctly. */
    public static function settlePopulation(int $current, int $target, float $ticks): int
    {
        if ($ticks <= 0 || $current === $target) {
            return max(0, $current);
        }

        $moved = $current + ($target - $current) * (1 - (1 - self::SETTLE_RATE) ** $ticks);

        // Always creep at least one resident so a small gap cannot stall forever.
        $moved = $target > $current
            ? max($moved, min($target, $current + 1))
            : min($moved, max($target, $current - 1));

        return max(0, (int) round($moved));
    }

    public static function taxRevenue(int $population, float $taxRate): float
    {
        return $population * self::CITIZEN_OUTPUT * self::clampTax($taxRate);
    }

    public static function taxLabel(float $taxRate): string
    {
        $rate = self::clampTax($taxRate);

        return match (true) {
            $rate <= 0.04 => 'Very low. The city fills up fast but collects almost nothing.',
            $rate <= 0.10 => 'Low. Steady growth with modest revenue.',
            $rate <= 0.16 => 'Balanced. Good revenue, mild pressure on new arrivals.',
            $rate <= 0.23 => 'High. Strong revenue, but residents start leaving.',
            default => 'Punishing. The city empties out quickly.',
        };
    }
}
