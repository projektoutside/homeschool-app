import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = name => readFileSync(new URL('../public/Games/CarKingFinal/js/' + name + '.js', import.meta.url), 'utf8');
function runtime(name, globals = {}) {
    const context = vm.createContext({ console, setTimeout, clearTimeout, performance, AbortController, ...globals });
    context.window = context;
    context.addEventListener = () => {};
    vm.runInContext(script(name), context);
    return context;
}

test('submitting a blank answer completes the reveal instead of locking the question', () => {
    const input = { value: '   ' };
    const ctx = runtime('game', { document: { getElementById: () => input } });
    const game = vm.runInContext('Object.create(CarGuessingGame.prototype)', ctx);
    let misses = 0;
    game.handleIncorrectGuess = () => { misses++; };
    game.submitGuess();
    game.submitGuess();
    assert.equal(misses, 1);
});

test('rapid screen changes expose only the last requested screen', async () => {
    const hidden = new Set();
    const screens = ['gameScreen','startScreen'].map(id => ({
        id, classList: { add: () => hidden.add(id), remove: () => hidden.delete(id),
            toggle: (_, flag) => flag ? hidden.add(id) : hidden.delete(id) }
    }));
    const ctx = runtime('game', { document: {
        querySelectorAll: () => screens, getElementById: id => screens.find(s => s.id === id)
    } });
    const game = vm.runInContext('Object.create(CarGuessingGame.prototype)', ctx);
    game.switchScreen('gameScreen');
    game.switchScreen('startScreen');
    await new Promise(resolve => setTimeout(resolve, 120));
    assert.deepEqual([...hidden], ['gameScreen']);
});

test('muting answer narration settles gameplay and suppresses the next clip', async () => {
    const played = [];
    class Audio extends EventTarget {
        constructor(path) { super(); this.path = path; }
        load() {}
        async play() { played.push(this); this.paused = false; }
        pause() { this.paused = true; }
    }
    const ctx = runtime('voice-system', { Audio });
    const voice = new ctx.AdvancedVoiceSystem();
    const sequence = voice.playCorrectSequence('model name.mp3');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(played.length, 1);
    voice.setEnabled(false);
    const result = await Promise.race([sequence.then(() => 'settled'), new Promise(r => setTimeout(() => r('stuck'), 80))]);
    assert.equal(result, 'settled');
    assert.equal(played.length, 1);
    assert.equal(played[0].paused, true);
});

test('damaged or read-only leaderboard storage cannot interrupt game over', () => {
    const ctx = runtime('game', { localStorage: {
        getItem: () => '{"score":30}', setItem() { throw Error('Storage is full'); }
    } });
    const game = vm.runInContext('Object.create(CarGuessingGame.prototype)', ctx);
    assert.deepEqual(Array.from(game.getHighScores()), []);
    assert.doesNotThrow(() => game.saveHighScores(40));
});

test('a failed name recording settles feedback after the first clip finishes', async () => {
    const clips = [];
    class Audio {
        constructor(path) { this.path = path; }
        play() { clips.push(this); return Promise.resolve(); }
        pause() {}
    }
    const voice = new (runtime('voice-system', { Audio }).AdvancedVoiceSystem)();
    const sequence = voice.playWrongSequence('cars/model name.mp3');
    await new Promise(resolve => setImmediate(resolve));
    clips[0].onended();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(clips.length, 2);
    assert.equal(clips[1].path, 'cars/model%20name.mp3');
    clips[1].onerror();
    await sequence;
    assert.equal(voice.currentAudio, null);
});

test('a superseded audio setup cannot start an old clip over a new question', async () => {
    const voice = new (runtime('voice-system').AdvancedVoiceSystem)();
    let finishSetup;
    const played = [];
    voice.createManagedAudio = path => {
        const audio = { play() { played.push(path); }, pause() {} };
        if (path === 'first') return new Promise(resolve => { finishSetup = () => resolve(audio); });
        return Promise.resolve(audio);
    };
    const first = voice.playClip('first');
    const second = voice.playClip('second');
    finishSetup();
    await first;
    assert.deepEqual(played, ['second']);
    voice.cancel();
    await second;
});
