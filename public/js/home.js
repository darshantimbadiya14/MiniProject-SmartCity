// Front page: time of day in the hero, and building levels on the street.
const press = (buttons, chosen) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === chosen)));

const hero = document.querySelector('.hero');
const times = [...document.querySelectorAll('.daylight button')];
times.forEach((button) => button.addEventListener('click', async () => {
    const scene = document.querySelector(`[data-scene="${button.dataset.time}"]`);
    press(times, button);
    if (!scene.src) {
        scene.src = scene.dataset.src;
        await scene.decode().catch(() => {});
    }
    if (button.getAttribute('aria-pressed') === 'true') { // still the latest choice
        hero.dataset.time = button.dataset.time;
    }
}));

const levels = [...document.querySelectorAll('.level-switch button')];
levels.forEach((button) => button.addEventListener('click', () => {
    press(levels, button);
    document.querySelectorAll('.street-row img').forEach((image, i) => {
        const next = image.dataset.image.replace('-9.webp', `-${button.dataset.level}.webp`);
        image.animate([{ transform: 'scaleY(.92)' }, { transform: 'scaleY(1.05)' }, { transform: 'none' }], { duration: 380, delay: i * 25, easing: 'ease-out' });
        image.src = next;
    });
}));
