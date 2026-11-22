const PHONICS_SHOP_SLOTS = { block: 'Block design', border: 'Answer border', effect: 'Celebration effect' };
const SHOP_POINT_REQUEST = 'LAHS_WORD_SHOP_REQUEST';
const SHOP_POINT_RESULT = 'LAHS_WORD_SHOP_RESULT';

const PHONICS_EFFECTS = {
    sparkle: { marks: ['✦', '✧'], colors: ['#ffd775', '#fff5c6'], count: 9, motion: 'burst' },
    rainbow: { marks: ['⌒', '●'], colors: ['#fe8489', '#f8cd64', '#76ddbe', '#b5a1ff'], count: 16, motion: 'ribbons' },
    hearts: { marks: ['♥', '♡'], colors: ['#ff80a7', '#f8afd6', '#ffdfda'], count: 12, motion: 'float' },
    stars: { marks: ['★', '✦'], colors: ['#ffdb79', '#fcb955', '#fff7ca'], count: 19, motion: 'shower' },
    confetti: { marks: ['▰', '◆', '●'], colors: ['#ffd364', '#d3a6ff', '#55e0c8'], count: 17, motion: 'shower' },
    bubbles: { marks: ['○', '◌', '◦'], colors: ['#79e6fa', '#b4ecff', '#ffcaff'], count: 12, motion: 'float' },
    lightning: { marks: ['ϟ', '↯'], colors: ['#b2f8ff', '#f2e6ff', '#d4a5ff'], count: 12, motion: 'zip' },
    snow: { marks: ['❄', '✼', '·'], colors: ['#d8f8ff', '#9de9ff', '#ffffff'], count: 19, motion: 'drift' },
    butterflies: { marks: ['🦋', '✿'], colors: ['#e8bbff', '#ffa3dc', '#ffea8a'], count: 14, motion: 'orbit' },
    fireworks: { marks: ['✷', '·', '✧'], colors: ['#fa9acf', '#a0feeb', '#ffe395'], count: 24, motion: 'fireworks' },
    sprinkles: { marks: ['▬', '▭', '▪'], colors: ['#ffa1ae', '#bca5ff', '#74e2bc'], count: 15, motion: 'sprinkle' },
    shimmer: { marks: ['◇', '◈', '✧'], colors: ['#d4bfff', '#9fe9fd', '#f0e8ff'], count: 18, motion: 'shimmer' },
    portal: { marks: ['◎', '✧', '•'], colors: ['#d7bbff', '#8dcefb', '#f2e1ff'], count: 26, motion: 'orbit' },
    dragon: { marks: ['♨', '❯', '·'], colors: ['#ffcc70', '#ff9c71', '#ff725b'], count: 26, motion: 'flame' },
    meteors: { marks: ['☄', '✦', '⟋'], colors: ['#ff83a1', '#ffe591', '#85f5ce', '#8ed7ff', '#d6a6ff'], count: 30, motion: 'meteors' }
};

function readPhonicsShopValue(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function savePhonicsShopValue(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch { return false; }
}

function normalizePhonicsWallet(raw) {
    return {
        balance: Number.isSafeInteger(raw?.balance) && raw.balance >= 0 ? raw.balance : 0,
        owned: Array.isArray(raw?.owned) ? [...new Set(raw.owned.filter(id => typeof id === 'string'))] : []
    };
}

function buyPhonicsCosmetic(raw, item) {
    const wallet = normalizePhonicsWallet(raw);
    if (!item || !Number.isSafeInteger(item.price) || item.price <= 0) return { reason: 'invalid', wallet };
    if (wallet.owned.includes(item.id)) return { reason: 'already_owned', wallet };
    if (wallet.balance < item.price) return { reason: 'insufficient_points', wallet };
    return { reason: 'bought', wallet: { balance: wallet.balance - item.price, owned: [...wallet.owned, item.id] } };
}

function normalizePhonicsEquipment(raw, owned) {
    const slots = {};
    for (const slot of Object.keys(PHONICS_SHOP_SLOTS)) {
        const item = raw?.slots?.[slot];
        slots[slot] = item?.id?.startsWith?.(slot + '-') && owned.includes(item.id)
            ? { id: item.id, enabled: item.enabled !== false }
            : { id: null, enabled: false };
    }
    return { slots, lowEffects: raw?.lowEffects === true };
}

function phonicsParticlePosition(motion, index, count, progress) {
    const angle = index * 2.39996;
    const spread = 90 + (index % 6) * 13;
    const offset = ((index * 77) % 290) - 145;
    switch (motion) {
        case 'float': return [offset * .68 * progress, -(66 + (index % 6) * 17) * progress, 15 * Math.sin(index * progress)];
        case 'shower': return [offset, -105 + 207 * progress, (index % 2 ? 1 : -1) * 160 * progress];
        case 'drift': return [offset + Math.sin(index + progress * 5) * 31, -104 + 203 * progress, 100 * progress];
        case 'orbit': return [Math.cos(angle + progress * 4) * spread * progress, Math.sin(angle + progress * 4) * spread * .62 * progress, 155 * progress];
        case 'zip': return [offset * progress, (index % 4 - 1.5) * 26 * progress, 45 * Math.sign(offset)];
        case 'ribbons': return [Math.cos(angle) * spread * progress, -Math.abs(Math.sin(angle)) * 74 * progress, offset * .55];
        case 'flame': return [offset * .34 * progress, -(68 + (index % 7) * 16) * progress, 20 * Math.sin(index)];
        case 'meteors': return [offset + 118 * progress, -110 + 199 * progress, -15];
        case 'sprinkle': return [offset * progress, 125 * (progress * progress - .55 * progress), 260 * progress];
        case 'fireworks': {
            const distance = (index < count / 2 ? -56 : 56);
            return [distance * progress + Math.cos(angle) * spread * .65 * progress, Math.sin(angle) * spread * progress - 34 * progress, 90 * progress];
        }
        case 'shimmer': return [offset * progress, Math.floor(index % 5 - 2) * 22 * progress, 45 * progress];
        default: return [Math.cos(angle) * spread * progress, Math.sin(angle) * spread * .6 * progress, 120 * progress];
    }
}

function showPhonicsEffect(target, effect, lowEffects = false) {
    const model = PHONICS_EFFECTS[effect];
    if (!model) return;
    target.querySelector(':scope > .phonics-effect-layer')?.remove();
    const layer = document.createElement('div');
    layer.className = 'phonics-effect-layer';
    layer.setAttribute('aria-hidden', 'true');
    target.appendChild(layer);
    const reduced = lowEffects || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const count = reduced ? 3 : model.count;
    const lifetime = reduced ? 480 : model.count > 20 ? 1380 : 990;
    for (let i = 0; i < count; i++) {
        const particle = document.createElement('span');
        particle.textContent = model.marks[i % model.marks.length];
        particle.style.color = model.colors[i % model.colors.length];
        particle.style.fontSize = (12 + (i % 5) * 5) + 'px';
        layer.appendChild(particle);
        if (reduced || !particle.animate) {
            particle.style.transform = 'translate(' + ((i - 1) * 37) + 'px, -10px)';
            continue;
        }
        const stages = [0, .3, .68, 1];
        const keys = stages.map((phase, index) => {
            const [x, y, angle] = phonicsParticlePosition(model.motion, i, count, phase);
            return {
                transform: 'translate(' + x + 'px, ' + y + 'px) rotate(' + angle + 'deg) scale(' + (phase === 0 ? .65 : 1) + ')',
                opacity: [0, 1, .86, 0][index],
                offset: phase
            };
        });
        particle.animate(keys, { duration: lifetime, delay: (i % 8) * 23, easing: 'ease-out', fill: 'both' });
    }
    window.setTimeout(() => layer.remove(), lifetime + 220);
}

class PhonicsShop {
    constructor({ onOpen, onClose }) {
        this.dialog = document.getElementById('phonicsWordShop');
        this.stage = document.getElementById('phonicsShopStage');
        this.cards = document.getElementById('phonicsShopCards');
        this.equipmentPanel = document.getElementById('phonicsEquipment');
        this.action = document.getElementById('phonicsShopAction');
        this.demo = document.getElementById('phonicsShopDemo');
        this.status = document.getElementById('phonicsShopStatus');
        this.onOpen = onOpen;
        this.onClose = onClose;
        this.category = 'block';
        this.catalog = [];
        this.wallet = normalizePhonicsWallet(null);
        this.hosted = window.parent !== window;
        this.requests = new Map();
        this.pending = false;

        document.getElementById('phonicsShopClose').addEventListener('click', () => this.close());
        this.dialog.addEventListener('close', () => {
            this.stage.querySelector('.phonics-effect-layer')?.remove();
            if (this.resumeOnClose !== false) this.onClose();
            this.resumeOnClose = true;
        });
        this.dialog.addEventListener('click', (event) => this.handleClick(event));
        this.action.addEventListener('click', () => this.activateItem());
        this.demo.addEventListener('click', () => {
            if (this.selected?.premium) this.rotatePremium();
            else this.previewEffect();
        });
        window.addEventListener('message', (event) => this.handleHostResult(event));
        window.addEventListener('wordPuzzleUserContextChanged', () => this.loadPlayer());
        window.LAHSPointsBridge?.onContextChange(({ totalPoints, sessionId }) => {
            if (!this.hosted) return;
            this.updateBalance(totalPoints);
            if (this.isOpen && sessionId && sessionId !== this.sessionId) this.refreshOwnership();
            this.sessionId = sessionId;
        });
        window.addEventListener('storage', (event) => {
            if (event.key === this.profileKey || (!this.hosted && event.key === this.walletKey)) {
                this.loadPlayer(true);
            }
            if (this.isOpen && this.hosted && event.key?.startsWith('lahs.user-points.')) this.refreshOwnership();
        });
        this.loadPlayer();
    }

    get isOpen() { return this.dialog.open; }

    get selected() { return this.catalog.find(item => item.id === this.selection); }

    loadPlayer(reload = false) {
        const key = window.getWordPuzzleStorageKey('wordPuzzleShopProfileV1');
        if (!reload && key === this.profileKey) return;
        this.profileKey = key;
        this.walletKey = window.getWordPuzzleStorageKey('wordPuzzleStandalonePointsV1');
        const profile = readPhonicsShopValue(key);
        if (this.hosted) {
            const snapshot = window.LAHSPointsBridge?.getState();
            this.wallet = normalizePhonicsWallet({ balance: snapshot?.totalPoints, owned: profile?.owned });
        } else {
            this.wallet = normalizePhonicsWallet(readPhonicsShopValue(this.walletKey));
        }
        this.equipment = normalizePhonicsEquipment(profile?.equipment, this.wallet.owned);
        this.updateBalance(this.wallet.balance);
        this.applyEquipment();
        if (this.isOpen) this.render();
    }

    saveProfile(next = this.equipment) {
        const saved = savePhonicsShopValue(this.profileKey, { equipment: next, owned: this.wallet.owned });
        if (saved) this.equipment = next;
        return saved;
    }

    updateBalance(points) {
        this.wallet.balance = Math.max(0, Math.trunc(Number(points) || 0));
        document.querySelectorAll('[data-shop-balance]').forEach(node => { node.textContent = String(this.wallet.balance); });
        if (this.isOpen) this.updatePreviewAction();
    }

    async open() {
        if (this.isOpen) return;
        this.onOpen();
        this.dialog.showModal();
        this.status.textContent = '';
        this.render();
        try {
            if (!this.catalog.length) {
                this.status.textContent = 'Opening the shop…';
                const response = await fetch('phonics-shop-catalog.json');
                if (!response.ok) throw new Error('Shop unavailable');
                this.catalog = await response.json();
                this.status.textContent = '';
                this.selectCategory(this.category);
            }
            if (this.hosted) await this.refreshOwnership();
        } catch {
            this.status.textContent = 'The shop could not load. Close it and try again.';
        }
    }

    close({ resume = true } = {}) {
        if (!this.isOpen) return;
        this.resumeOnClose = resume;
        this.dialog.close();
    }

    handleClick(event) {
        const target = event.target.closest('button');
        if (target?.dataset.shopCategory) this.selectCategory(target.dataset.shopCategory);
        else if (target?.dataset.shopItem) {
            this.selection = target.dataset.shopItem;
            this.status.textContent = '';
            this.render();
            if (this.selected?.slot === 'effect') this.previewEffect();
        } else if (target?.dataset.shopToggle) {
            const slot = target.dataset.shopToggle;
            const equipped = this.equipment.slots[slot];
            if (!equipped?.id) return;
            this.updateEquipment({
                ...this.equipment,
                slots: { ...this.equipment.slots, [slot]: { ...equipped, enabled: !equipped.enabled } }
            }, slot);
        } else if (target?.id === 'phonicsReduceEffects') {
            this.updateEquipment({ ...this.equipment, lowEffects: !this.equipment.lowEffects }, 'reduced');
        }
    }

    selectCategory(category) {
        this.category = category;
        const list = this.getItems();
        this.selection = list[0]?.id;
        this.status.textContent = '';
        this.cards.parentElement.scrollTop = 0;
        this.render();
    }

    getItems() {
        return this.catalog.filter(item => this.category === 'collection'
            ? this.wallet.owned.includes(item.id) : item.slot === this.category);
    }

    render() {
        const focusItem = document.activeElement?.dataset?.shopItem;
        this.dialog.querySelectorAll('[data-shop-category]').forEach(tab => {
            tab.setAttribute('aria-pressed', String(tab.dataset.shopCategory === this.category));
        });
        const items = this.getItems();
        if (!items.some(item => item.id === this.selection)) this.selection = items[0]?.id;
        this.cards.innerHTML = items.map(item => {
            const equipped = this.equipment.slots[item.slot].id === item.id;
            const state = equipped ? 'Selected' : this.wallet.owned.includes(item.id) ? 'Owned' : item.price + ' pts';
            const selected = this.selection === item.id;
            return '<button type="button" class="phonics-shop-card" data-shop-item="' + item.id + '" aria-pressed="' + selected + '">' +
                this.getSample(item) + '<span class="phonics-item-label">' + item.label +
                '</span><span class="phonics-item-state">' + item.rarity + ' · ' + state + '</span></button>';
        }).join('');
        if (focusItem) this.cards.querySelector('[data-shop-item="' + focusItem + '"]')?.focus({ preventScroll: true });

        this.equipmentPanel.hidden = this.category !== 'collection';
        if (this.category === 'collection') this.renderEquipment();
        this.renderPreview();
    }

    renderEquipment() {
        const rows = Object.entries(PHONICS_SHOP_SLOTS).map(([slot, label]) => {
            const current = this.equipment.slots[slot];
            const item = this.catalog.find(entry => entry.id === current.id);
            return '<div><span><strong>' + label + '</strong><small>' + (item?.label ?? 'Standard') +
                '</small></span><button type="button" class="phonics-soft" data-shop-toggle="' + slot + '" aria-label="' + label +
                '" aria-pressed="' + current.enabled + '"' + (item ? '' : ' disabled') + '>' +
                (current.enabled ? 'On' : 'Off') + '</button></div>';
        });
        this.equipmentPanel.innerHTML = rows.join('') + '<div><span><strong>Low effects</strong><small>Gentler celebrations</small></span>' +
            '<button type="button" class="phonics-soft" id="phonicsReduceEffects" aria-pressed="' + this.equipment.lowEffects +
            '">' + (this.equipment.lowEffects ? 'On' : 'Off') + '</button></div>';
    }

    getSample(item) {
        if (!item) return '<span class="phonics-sample letter-sample">A</span>';
        const design = item.id.slice(item.slot.length + 1);
        if (item.slot === 'effect') {
            const palette = PHONICS_EFFECTS[design]?.colors;
            return '<span class="phonics-sample effect-sample" style="--effect-accent:' + palette[0] + '">' + item.icon + '</span>';
        }
        return '<span class="phonics-sample ' + (item.slot === 'block' ? 'letter-sample' : 'border-sample') +
            '" data-' + item.slot + '-design="' + design + '">' + (item.slot === 'block' ? 'A' : '<span aria-hidden="true">·</span>') + '</span>';
    }

    renderPreview() {
        const item = this.selected;
        this.stage.innerHTML = this.getSample(item);
        if (item?.premium) this.showPremiumAngle(3);
        document.getElementById('phonicsShopItemTitle').textContent = item?.label ?? 'My Collection';
        document.getElementById('phonicsShopItemInfo').textContent = item ? item.rarity + ' · ' + item.price + ' points'
            : this.catalog.length ? 'Designs you unlock appear here.' : '';
        this.demo.hidden = item?.slot !== 'effect' && !item?.premium;
        this.demo.textContent = item?.premium ? 'Rotate' : 'Play effect';
        this.updatePreviewAction();
    }

    updatePreviewAction() {
        const item = this.selected;
        this.action.hidden = !item;
        if (!item) return;
        const owned = this.wallet.owned.includes(item.id);
        const equipped = this.equipment.slots[item.slot].id === item.id && this.equipment.slots[item.slot].enabled;
        const affordable = this.wallet.balance >= item.price;
        this.action.disabled = this.pending || equipped || (!owned && !affordable);
        this.action.textContent = equipped ? 'Equipped' : owned ? 'Equip' : affordable ? 'Buy · ' + item.price : item.price - this.wallet.balance + ' more points';
    }

    updateEquipment(next, focus) {
        if (!this.saveProfile(next)) {
            this.status.textContent = 'This device could not save your design.';
            return;
        }
        this.applyEquipment();
        this.render();
        if (focus === 'reduced') this.equipmentPanel.querySelector('#phonicsReduceEffects')?.focus();
        else if (focus) this.equipmentPanel.querySelector('[data-shop-toggle="' + focus + '"]')?.focus();
        this.status.textContent = 'Design saved.';
    }

    applyEquipment() {
        const board = document.getElementById('gameplayPage');
        for (const slot of ['block', 'border']) {
            const item = this.equipment.slots[slot];
            const attribute = 'data-' + slot + '-design';
            if (item.enabled && item.id) board.setAttribute(attribute, item.id.slice(slot.length + 1));
            else board.removeAttribute(attribute);
        }
        board.dataset.lowEffects = String(this.equipment.lowEffects);
    }

    rotatePremium() {
        const item = this.selected;
        if (!item?.premium) return;
        this.showPremiumAngle((this.premiumAngle + 1) % 5);
    }

    showPremiumAngle(angle) {
        this.premiumAngle = angle;
        const style = this.selected.id.slice(6);
        const url = new URL('Art/PhonicsBlocks/' + style + '-' + angle + '.webp', document.baseURI);
        const rotation = 'url("' + url.href + '")';
        this.stage.querySelector('.letter-sample')?.style.setProperty('--premium-angle', rotation);
    }

    previewEffect() {
        if (this.selected?.slot === 'effect') {
            showPhonicsEffect(this.stage, this.selected.id.slice(7), this.equipment.lowEffects);
        }
    }

    celebrate(target, completion = false) {
        const effect = this.equipment.slots.effect;
        if (!effect.enabled && !completion) return;
        showPhonicsEffect(target, effect.enabled ? effect.id.slice(7) : 'stars', this.equipment.lowEffects);
    }

    async activateItem() {
        const item = this.selected;
        if (!item || this.pending) return;
        if (this.wallet.owned.includes(item.id)) {
            this.updateEquipment({
                ...this.equipment,
                slots: { ...this.equipment.slots, [item.slot]: { id: item.id, enabled: true } }
            });
            return;
        }
        if (this.wallet.balance < item.price) return;
        const profile = this.profileKey;
        this.pending = true;
        this.updatePreviewAction();
        this.status.textContent = 'Unlocking…';
        try {
            const result = this.hosted ? await this.requestHost('buy', item.id) : await this.buyStandalone(item);
            if (profile !== this.profileKey) return;
            if (typeof result.totalPoints === 'number') this.updateBalance(result.totalPoints);
            if (!result.accepted) {
                const messages = {
                    insufficient_points: 'You need a few more points.',
                    storage_unavailable: 'This device could not save your purchase.'
                };
                this.status.textContent = messages[result.reason] || 'The wallet is busy. Try again in a moment.';
                return;
            }
            if (!this.wallet.owned.includes(item.id)) this.wallet.owned.push(item.id);
            this.saveProfile();
            this.render();
            this.status.textContent = item.label + ' unlocked!';
            showPhonicsEffect(this.stage, 'sparkle', this.equipment.lowEffects);
        } catch {
            this.status.textContent = 'The wallet is busy. Try again in a moment.';
        } finally {
            this.pending = false;
            this.updatePreviewAction();
        }
    }

    withStandaloneWallet(action) {
        const key = this.walletKey;
        const transact = () => action(normalizePhonicsWallet(readPhonicsShopValue(key)), key);
        return navigator.locks ? navigator.locks.request(key, transact) : Promise.resolve().then(transact);
    }

    buyStandalone(item) {
        return this.withStandaloneWallet((wallet, key) => {
            const result = buyPhonicsCosmetic(wallet, item);
            const accepted = result.reason === 'already_owned'
                || (result.reason === 'bought' && savePhonicsShopValue(key, result.wallet));
            return { accepted, totalPoints: accepted ? result.wallet.balance : wallet.balance,
                reason: !accepted && result.reason === 'bought' ? 'storage_unavailable' : result.reason };
        });
    }

    recordStandalonePoints(points) {
        if (this.hosted) return;
        void this.withStandaloneWallet((wallet, key) => {
            wallet.balance += points;
            if (savePhonicsShopValue(key, wallet) && key === this.walletKey) this.updateBalance(wallet.balance);
        });
    }

    async refreshOwnership() {
        const key = this.profileKey;
        if (!this.hosted || !window.LAHSPointsBridge?.getState().sessionId) return;
        try {
            const result = await this.requestHost('list');
            if (!result.accepted || !Array.isArray(result.owned) || key !== this.profileKey) return;
            this.wallet.owned = [...new Set(result.owned)].filter(id => typeof id === 'string');
            this.equipment = normalizePhonicsEquipment(this.equipment, this.wallet.owned);
            this.saveProfile();
            this.applyEquipment();
            if (this.isOpen) this.render();
        } catch {
            // A connection failure leaves the previous collection visible.
        }
    }

    requestHost(action, itemId) {
        const snapshot = window.LAHSPointsBridge?.getState();
        if (!snapshot?.sessionId) return Promise.resolve({ accepted: false, reason: 'wallet_sync' });
        return new Promise((resolve) => {
            const requestId = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
            const timeout = setTimeout(() => {
                this.requests.delete(requestId);
                resolve({ accepted: false, reason: 'wallet_sync' });
            }, 6500);
            this.requests.set(requestId, { resolve, timeout, userId: snapshot.userId });
            window.parent.postMessage({ type: SHOP_POINT_REQUEST, gameId: 'word-puzzle-game',
                sessionId: snapshot.sessionId, requestId, action, itemId }, window.location.origin);
        });
    }

    handleHostResult(event) {
        if (event.source !== window.parent || event.origin !== window.location.origin || event.data?.type !== SHOP_POINT_RESULT) return;
        const request = this.requests.get(event.data.requestId);
        if (!request || request.userId !== event.data.userId) return;
        clearTimeout(request.timeout);
        this.requests.delete(event.data.requestId);
        request.resolve(event.data);
    }
}
