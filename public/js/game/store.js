/** Small settings the browser remembers. Storage can be blocked, so never rely on it. */
export const recall = (key, fallback) => {
    try {
        return localStorage.getItem(`smartcity.${key}`) ?? fallback;
    } catch {
        return fallback;
    }
};
export const remember = (key, value) => {
    try {
        localStorage.setItem(`smartcity.${key}`, value);
    } catch { /* private browsing */ }
};

export const rupees = (amount) => `${amount < 0 ? '−' : ''}₹${Math.abs(Math.round(amount)).toLocaleString('en-IN')}`;
export const signed = (amount, format = String) => `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${format(Math.abs(amount))}`;
export const plural = (n, word) => `${Number(n).toLocaleString('en-IN')} ${n === 1 ? word : word.endsWith('s') ? `${word}es` : `${word}s`}`;
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Builds an element: el('b.money', 'text') or el('div', child, child). */
export function el(tag, ...children) {
    const [name, ...classes] = tag.split('.');
    const node = document.createElement(name);
    node.className = classes.join(' ');
    node.append(...children.filter((child) => child !== null && child !== undefined));
    return node;
}

export function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#i-${name}`);
    svg.append(use);
    return svg;
}
