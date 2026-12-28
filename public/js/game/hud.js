import { $, el, icon, plural, recall, remember, rupees, signed } from './store.js';
import { sound } from './sound.js';

const RANKS = [[250, 'Village'], [450, 'Town'], [650, 'City'], [850, 'Metropolis']];

/** Figures along the top of the screen, plus messages and the next goal. */
export class Hud {
    constructor() {
        this.shown = {};
        this.running = {};
    }

    /** Counts a number up or down to its new value. */
    count(id, value, format) {
        const node = $(`#${id}`);
        const from = this.shown[id] ?? value;
        this.shown[id] = value;
        cancelAnimationFrame(this.running[id]);
        if (from !== value) {
            const stat = node.closest('.stat');
            stat.classList.remove('went-up', 'went-down');
            void stat.offsetWidth; // restarts the animation
            stat.classList.add(value > from ? 'went-up' : 'went-down');
        }
        const start = performance.now();
        const step = (now) => {
            const t = Math.min(1, (now - start) / 450);
            node.textContent = format(from + (value - from) * (1 - (1 - t) ** 3));
            if (t < 1) {
                this.running[id] = requestAnimationFrame(step);
            }
        };
        step(from === value ? start + 450 : start);
    }

    budget(value) {
        this.count('hud-budget', value, rupees);
    }

    show({ city, economy }) {
        const whole = (n) => Math.round(n).toLocaleString('en-IN');
        $('#hud-name').textContent = city.name;
        this.budget(city.budget);
        this.count('hud-population', city.population, whole);
        this.count('hud-happiness', city.happiness, whole);
        this.count('hud-score', city.score, whole);
        this.count('hud-flow', economy.traffic.flow, (n) => `${Math.round(n)}%`);
        const { congested, flow } = economy.traffic;
        $('#hud-jams').textContent = congested ? `${plural(congested, 'jam')}` : 'traffic flow';
        $('.stat-traffic').classList.toggle('jammed', flow < 60);
        $('#hud-tax').textContent = `${Math.round(city.tax_rate * 100)}%`;
        $('#hud-capacity').textContent = whole(economy.housing_capacity);
        $('#hud-net').textContent = signed(economy.net_per_tick, rupees);
        $('#hud-net').className = economy.net_per_tick < 0 ? 'tone-bad' : 'tone-money';
        $('.tone-mood use').setAttribute('href', city.happiness < 40 ? '#i-frown' : '#i-smile');

        const next = RANKS.find(([score]) => city.score < score);
        $('#hud-next').textContent = next ? `${next[1]} at ${next[0]}` : 'top rank';
        if (this.rank && this.rank !== city.rank && city.score > this.score) {
            this.toast(`${city.name} has grown into a ${city.rank}!`, 'star');
            sound.play('rank');
        }
        this.rank = city.rank;
        this.score = city.score;
        $('#hud-rank').textContent = city.rank;
    }

    toast(text, glyph = 'check', bad = false) {
        const toast = el(bad ? 'p.toast.toast-bad' : 'p.toast', icon(glyph), text);
        const tray = $('#toasts');
        tray.append(toast);
        while (tray.children.length > 3) {
            tray.firstChild.remove();
        }
        setTimeout(() => toast.classList.add('leaving'), 3200 + text.length * 25);
        setTimeout(() => toast.remove(), 3600 + text.length * 25);
    }

    refuse(message) {
        this.toast(message, 'alert', true);
        sound.play('refuse');
    }

    /** Money gained or spent, drifting up from where it happened. */
    float(point, amount) {
        const label = el(amount < 0 ? 'b.float' : 'b.float.float-gain', signed(amount, rupees));
        label.style.left = `${point.x}px`;
        label.style.top = `${point.y}px`;
        $('#floats').append(label);
        setTimeout(() => label.remove(), 1400);
    }

    /** One suggestion at a time, always the most basic thing still missing. */
    goal({ city, economy, placed_buildings: buildings }) {
        const has = (test) => buildings.some(test);
        const next = RANKS.find(([score]) => city.score < score);
        const goals = [
            [!has((b) => b.category === 'road'), 'Lay your first road', 'road'],
            [!has((b) => b.category === 'residential'), 'Build homes for your first residents', 'residential'],
            [!has((b) => b.category === 'commercial' || b.category === 'industrial'), 'Open a business to earn income', 'commercial'],
            [economy.net_per_tick < 0, 'Stop losing money each tick', 'commercial'],
            [economy.traffic.unserved > 0, `${plural(economy.traffic.unserved, 'business')} without a road. Connect ${economy.traffic.unserved === 1 ? 'it' : 'them'} to earn in full`, 'road'],
            [economy.traffic.flow < 65, 'Clear the jams: widen the reddest roads', 'traffic'],
            [!has((b) => b.code === 'park'), 'Plant a park to lift the mood', 'other'],
            [city.happiness < 50, 'Raise happiness to 50', 'other'],
            [!has((b) => b.level > 1), 'Upgrade any building to level 2', null],
            [economy.housing_capacity > 0 && city.population >= economy.housing_capacity * 0.95, 'Homes are full. Build more housing', 'residential'],
            [next, next && `Reach a score of ${next[0]} to become a ${next[1]}`, 'hall'],
            [true, 'Expand across the river and beyond', 'road'],
        ];
        const [, text, target] = goals.find(([wanted]) => wanted);
        const box = $('#goal');
        const previous = recall('goal', '');
        if (previous && previous !== text && !box.hidden) {
            box.classList.remove('goal-new');
            void box.offsetWidth;
            box.classList.add('goal-new');
        }
        remember('goal', text);
        $('#goal-text').textContent = text;
        box.dataset.target = target || '';
        box.hidden = false;
    }
}

const FIGURES = [
    ['income', 'Income', rupees, 1],
    ['upkeep', 'Upkeep', rupees, -1],
    ['capacity', 'Residents', String, 1],
    ['happiness', 'Mood', (n) => signed(n), 1],
];

/** Panel for whatever is selected: a building, empty land or an area. */
export class Inspector {
    constructor(onAction) {
        this.node = $('#inspector');
        this.node.addEventListener('click', (event) => {
            const button = event.target.closest('[data-act]');
            if (button && !button.disabled) {
                onAction(button.dataset.act);
            }
        });
    }

    close() {
        this.node.hidden = true;
        document.body.classList.remove('inspecting');
    }

    open(title, subtitle, ...content) {
        const close = el('button.key', icon('close'), el('span.sr', 'Close'));
        close.dataset.act = 'close';
        this.node.replaceChildren(el('header.sheet-head', el('div', el('h2', title), subtitle && el('p.muted', subtitle)), close), ...content.filter(Boolean));
        if (this.node.hidden) {
            this.node.hidden = false;
        }
        document.body.classList.add('inspecting');
    }

    action(act, glyph, label, amount, { style = 'btn', disabled = false } = {}) {
        const button = el(`button.${style.replace(/ /g, '.')}`, icon(glyph), el('span', label), amount && el('b', amount));
        button.type = 'button';
        button.dataset.act = act;
        button.disabled = disabled;
        return button;
    }

    building(record, type, maxLevel, budget) {
        const image = el('img.inspector-art');
        image.src = `${document.querySelector('meta[name="base-url"]').content}/img/buildings/${record.model_key}-${record.level}.webp`;
        image.alt = '';
        const levels = record.upgradable && el('p.levels', ...Array.from({ length: maxLevel }, (_, i) => el(i < record.level ? 'i.on' : 'i')), `Level ${record.level} of ${maxLevel}`);
        const table = el('dl.figures');
        FIGURES.forEach(([key, label, format, good]) => {
            const value = record.stats[key];
            const next = record.next_stats?.[key];
            if (!value && !next) {
                return;
            }
            const change = next !== undefined && next !== value
                ? el(`span.${(next - value) * good > 0 ? 'better' : 'worse'}`, icon('arrow'), format(next)) : null;
            table.append(el('dt', label), el('dd', format(value), change));
        });
        const cost = record.next_upgrade_cost;
        this.open(record.name, null, image, levels, table.childElementCount ? table : null,
            record.upgradable && cost === null && el('p.muted', 'This is as good as it gets.'),
            cost !== null && record.upgradable && cost > budget && el('p.muted', `You need ${rupees(cost - budget)} more to upgrade.`),
            el('div.actions',
                record.upgradable && cost !== null ? this.action('upgrade', 'up', `Upgrade to level ${record.level + 1}`, rupees(cost), { disabled: cost > budget }) : null,
                this.action('demolish', 'demolish', 'Demolish', `+${rupees(record.refund_value)}`, { style: 'btn btn-danger' })));
    }

    /** A stretch of road: how busy it is, and what widening it would cost. */
    road(record, { lanes, load, bridge, wider, street, price, streetPrice, jammed }, budget) {
        const state = load >= 100 ? ['Jammed', 'worse'] : load >= 70 ? ['Busy', 'busy-road'] : ['Flowing freely', 'better'];
        const fill = el('i');
        fill.style.width = `${Math.min(100, load)}%`;
        const meter = el('div.road-meter', el('p', el(`b.${state[1]}`, state[0]), ` at ${load}% of what it can carry`), el(`span.bar.${state[1]}`, fill));
        this.open(bridge ? `${record.name} bridge` : record.name, `${lanes} lanes, ${lanes / 2} each way`, meter,
            jammed > 0 && el('p.muted', `${plural(jammed, 'tile')} of this street ${jammed === 1 ? 'is' : 'are'} jammed.`),
            !wider && el('p.muted', load >= 70 ? 'This is the widest road there is. A second route would share the load.' : 'This is the widest road there is.'),
            el('div.actions',
                wider && street.length > 1 ? this.action('street-widen', 'road', `Widen this street to ${laneName(wider)}, ${street.length} tiles`, rupees(streetPrice), { disabled: price > budget }) : null,
                wider ? this.action('road-widen', 'up', `Widen only this tile`, rupees(price), { style: street.length > 1 ? 'btn btn-quiet' : 'btn', disabled: price > budget }) : null,
                this.action('demolish', 'demolish', 'Demolish', `+${rupees(record.refund_value)}`, { style: 'btn btn-danger' })));
    }

    land(price, budget, water) {
        this.open(water ? 'River' : 'Wild land', water ? 'Only roads can be built here. They become bridges.' : 'Yours for the asking, wherever it is.',
            price > budget && el('p.muted', `You need ${rupees(price - budget)} more.`),
            el('div.actions', this.action('unlock', 'land', 'Buy this land', rupees(price), { disabled: price > budget })));
    }

    area(count, { land, price, free, road, roadPrice, roadType, wider, widen, widenPrice, structures, refund }) {
        const actions = [
            land && this.action('area-land', 'land', `Buy ${plural(land, 'tile')}`, rupees(land * price)),
            road && roadType && this.action('area-roads', 'road', `Pave ${plural(road, 'tile')} with ${laneName(roadType)}`, rupees(roadPrice)),
            widen > 0 && !roadType && this.action('area-widen', 'road', `Widen ${plural(widen, 'road tile')} to ${laneName(wider)}`, rupees(widenPrice)),
            structures && this.action('area-demolish', 'demolish', `Demolish ${plural(structures, 'structure')}`, `+${rupees(refund)}`, { style: 'btn btn-danger' }),
        ].filter(Boolean);
        this.open(`${plural(count, 'tile')} selected`, null, actions.length ? el('div.actions', ...actions)
            : el('p.muted', free ? 'This land is yours. Pick a road below to pave it.' : 'Nothing to do here.'));
    }

    busy(on) {
        this.node.querySelectorAll('button').forEach((button) => { button.disabled = on || button.disabled; });
        this.node.classList.toggle('busy', on);
    }
}

const laneName = (type) => ({ road: '2 lanes', road_4lane: '4 lanes', road_6lane: '6 lanes' }[type.model_key] || type.name);

const TAX_NOTES = [
    [4, 'Very low. The city fills up fast but collects almost nothing.'],
    [10, 'Low. Steady growth with modest revenue.'],
    [16, 'Balanced. Good revenue, mild pressure on new arrivals.'],
    [23, 'High. Strong revenue, but residents start leaving.'],
    [30, 'Punishing. The city empties out quickly.'],
];

/** Name, tax, books and score, in one place. */
export class CityHall {
    constructor(onSave) {
        this.dialog = $('#hall');
        this.tax = $('#hall-tax');
        this.tax.addEventListener('input', () => this.describeTax());
        $('#hall-form').addEventListener('submit', async (event) => {
            event.preventDefault();
            const button = $('#hall-form .btn');
            const name = $('#hall-name').value.trim();
            if (!name) {
                $('#hall-error').textContent = 'City name cannot be empty.';
                return;
            }
            button.disabled = true;
            $('#hall-error').textContent = '';
            try {
                await onSave({ name, tax_rate: this.tax.value / 100 });
                this.dialog.close();
            } catch (error) {
                $('#hall-error').textContent = error.message;
            }
            button.disabled = false;
        });
    }

    describeTax() {
        const percent = Number(this.tax.value);
        $('#hall-tax-value').textContent = `${percent}%`;
        $('#hall-tax-note').textContent = TAX_NOTES.find(([top]) => percent <= top)[1];
        this.tax.style.setProperty('--at', `${percent / 0.3}%`);
    }

    open(state, focusTax = false) {
        $('#hall-name').value = state.city.name;
        this.tax.value = Math.round(state.city.tax_rate * 100);
        this.describeTax();
        $('#hall-error').textContent = '';
        this.figures(state);
        this.dialog.showModal();
        if (focusTax) {
            this.tax.focus();
        }
    }

    figures({ city, economy }) {
        const rows = (node, list) => $(node).replaceChildren(...list.flatMap(([label, value, tone]) => [el('dt', label), el(tone ? `dd.${tone}` : 'dd', value)]));
        rows('#hall-money', [
            ['Business income', signed(economy.building_income + economy.traffic.income_cost, rupees)],
            ...(economy.traffic.income_cost >= 1 ? [['Lost to traffic', signed(-economy.traffic.income_cost, rupees), 'tone-bad']] : []),
            ['Taxes', signed(economy.tax_revenue, rupees)],
            ['Upkeep', signed(-economy.upkeep, rupees)],
            [`Net, every ${Math.round(economy.tick_interval_seconds)}s`, signed(economy.net_per_tick, rupees), economy.net_per_tick < 0 ? 'total.tone-bad' : 'total'],
        ]);
        rows('#hall-people', [
            ['Living here', city.population],
            ['Settling toward', economy.population_target],
            ['Room for', economy.housing_capacity, 'total'],
        ]);
        const { flow, trips, stranded, congested, happiness_cost: mood } = economy.traffic;
        rows('#hall-traffic', [
            ['Trips made', trips],
            ...(stranded ? [['Trips with no road to take', stranded, 'tone-bad']] : []),
            ['Jammed road tiles', congested, congested ? 'tone-bad' : ''],
            ...(mood ? [['Happiness lost', signed(-mood), 'tone-bad']] : []),
            ['Flow', `${flow}%`, 'total'],
        ]);
        $('#hall-score').textContent = `${city.score} / 1000`;
        const names = { infrastructure: ['Structures', '30%'], economy: ['Business', '25%'], population: ['Population', '20%'], happiness: ['Happiness', '15%'], environment: ['Parks', '10%'] };
        $('#hall-bars').replaceChildren(...Object.entries(names).map(([key, [label, weight]]) => {
            const bar = el('i');
            bar.style.width = `${economy.score_parts[key]}%`;
            return el('li', el('span', label, el('small', ` ${weight}`)), el('span.bar', bar), el('b', economy.score_parts[key]));
        }));
    }
}

export function showStandings(rows) {
    $('#standings-list').replaceChildren(...rows.map((row) => el(row.is_you ? 'li.you' : 'li',
        el('b.place', row.rank), el('span', el('strong', row.city_name), el('small', `${row.owner_name} · ${row.title}`)),
        el('span.standing-score', el('b', row.score), el('small', plural(row.population, 'resident'))))));
}
