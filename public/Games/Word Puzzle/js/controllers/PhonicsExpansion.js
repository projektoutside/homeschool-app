class PhonicsExpansion {
    constructor(game) {
        this.game = game;
        this.panel = document.getElementById('phonicsLandingContent');
        this.landing = document.getElementById('phonicsLanding');
        this.gameplay = document.getElementById('gameplayPage');
        this.lesson = document.getElementById('phonicsLesson');
        this.headerShop = document.getElementById('phonicsShopButton');
        this.progress = newFamilyProgress();
        this.practice = null;
        this.activeFamily = null;
        this.shop = new PhonicsShop({
            onOpen: () => this.narrator().stop(),
            onClose: () => {
                if (this.game.currentPage === 'gameplayPage' && window.wordGameController?.isPhonics) {
                    this.narrator().restartSound();
                } else if (this.game.currentPage === 'phonicsLanding' && this.view === 'intro') {
                    this.speakIntro();
                }
            }
        });
        this.panel.addEventListener('click', (event) => {
            const action = event.target.closest('[data-phonics-action]')?.dataset.phonicsAction;
            if (action) this.handleAction(action);
        });
        document.getElementById('phonicsLandingBack').addEventListener('click', () => {
            if (this.view === 'mode') this.game.showMainMenu();
            else this.enter();
        });
        this.headerShop.addEventListener('click', () => {
            if (!window.wordGameController?.roundInputLocked()) this.shop.open();
        });
        document.getElementById('phonicsLandingShop').addEventListener('click', () => this.shop.open());
        window.addEventListener('wordPuzzleUserContextChanged', () => this.refreshPlayer());
    }

    narrator() {
        this.game.phonicsNarrator ??= new PhonicsNarrator(window.musicController);
        return this.game.phonicsNarrator;
    }

    key() {
        return window.getWordPuzzleStorageKey('wordPuzzleFamilyProgressV1');
    }

    refreshPlayer() {
        const key = this.key();
        if (key === this.progressKey) return;
        this.progressKey = key;
        this.practice = null;
        try {
            this.progress = normalizeFamilyProgress(JSON.parse(localStorage.getItem(key)));
        } catch {
            this.progress = newFamilyProgress();
        }
    }

    saveProgress(progress) {
        this.progress = progress;
        try {
            localStorage.setItem(this.progressKey, JSON.stringify(progress));
        } catch {
            // The lesson can still be completed in the current session.
        }
    }

    leave() {
        this.activeFamily = null;
        this.practice = null;
        this.narratorIfReady()?.stop();
        this.shop.close({ resume: false });
        this.lesson.hidden = true;
        this.headerShop.hidden = true;
    }

    narratorIfReady() {
        return this.game.phonicsNarrator;
    }

    show(view, markup) {
        this.narratorIfReady()?.stop();
        if (window.wordGameController) {
            window.wordGameController.cleanup();
            window.wordGameController = null;
        }
        this.game.hideFeedback();
        this.game.hideAllPages();
        this.view = view;
        this.game.currentPage = 'phonicsLanding';
        this.landing.dataset.view = view;
        this.panel.innerHTML = markup;
        this.landing.style.display = 'grid';
        this.panel.querySelector('h2')?.focus({ preventScroll: true });
    }

    enter() {
        this.refreshPlayer();
        this.leave();
        this.show('mode', [
            '<div class="phonics-mode-heading"><h2 tabindex="-1">Phonics</h2><p>Which adventure today?</p></div>',
            '<div class="phonics-mode-grid">',
            '<button class="phonics-mode-card phonics-mode-normal" data-phonics-action="normal"><span class="phonics-mode-art" aria-hidden="true">A<span>B</span></span><strong>Normal Mode</strong><small>Listen and build a word.</small></button>',
            '<button class="phonics-mode-card phonics-mode-family" data-phonics-action="family"><span class="phonics-mode-art" aria-hidden="true"><span>C</span>AT</span><strong>Word Family Mode</strong><small>Find words that rhyme.</small></button></div>'
        ].join(''));
        window.musicController?.startMainMenuMusic();
    }

    showFamily() {
        const index = this.practice?.family ?? this.progress.family;
        const family = PHONICS_FAMILIES[index];
        if (!family) {
            this.showFinished();
            return;
        }
        const wordIndex = this.practice?.word ?? this.progress.word;
        const preview = family.words.map((word) => {
            const onset = word.slice(0, -family.ending.length);
            const start = word === 'SAM' ? 'S' : onset;
            const ending = word === 'SAM' ? 'am' : family.ending;
            return '<li><span>' + start + '</span><b>' + ending + '</b></li>';
        }).join('');
        this.show('intro',
            '<section class="phonics-story" data-story-color="' + family.color + '">' +
            '<div class="phonics-illustration" aria-hidden="true"><span>' + family.icon + '</span></div>' +
            '<div class="phonics-story-copy"><p class="phonics-step">' + (this.practice ? 'Practice' : 'Family ' + (index + 1) + ' of 7') + '</p>' +
            '<h2 tabindex="-1">The <em>-' + family.ending + '</em><br>word family!</h2>' +
            '<p>Listen for the same ending.</p><ul class="phonics-word-preview">' + preview + '</ul>' +
            (family.ending === 'AM' ? '<p class="phonics-name-note">Sam can be someone’s name.</p>' : '') +
            '<div class="phonics-page-actions"><button class="phonics-cta" data-phonics-action="start">' + (wordIndex ? 'Continue' : 'Start') +
            '</button><button class="phonics-soft" data-phonics-action="intro-audio"><span aria-hidden="true">🔊</span> Listen</button></div></div></section>'
        );
        this.speakIntro();
    }

    speakIntro() {
        const family = PHONICS_FAMILIES[this.practice?.family ?? this.progress.family];
        if (family) this.narrator().playFamilySequence(['family/intro/' + family.ending.toLowerCase()]);
    }

    startFamily() {
        const index = this.practice?.family ?? this.progress.family;
        if (this.view !== 'intro' || !PHONICS_FAMILIES[index]) return;
        this.activeFamily = PHONICS_FAMILIES[index];
        this.view = 'starting';
        this.narrator().stop();
        this.configurePhonics();
        const music = window.musicController;
        music?.prepareAnswerSounds();
        music?.prepareNarratedGameplayMusic();
        this.game.startCountdown();
    }

    configurePhonics() {
        this.game.selectedDifficulty = 'phonics';
        this.game.gameState.level = PHONICS_LEVEL;
        this.game.gameState.timeLimit = 0;
    }

    handleAction(action) {
        if (action === 'normal') {
            this.leave();
            this.configurePhonics();
            this.game.startGame();
        } else if (action === 'family' || action === 'next') {
            this.showFamily();
        } else if (action === 'intro-audio') {
            this.speakIntro();
        } else if (action === 'start') {
            this.startFamily();
        } else if (action === 'replay') {
            this.practice = null;
            this.saveProgress(newFamilyProgress());
            this.showFamily();
        } else if (action === 'practice') {
            this.showPractice();
        } else if (/^practice-[0-6]$/.test(action)) {
            this.practice = { family: Number(action.at(-1)), word: 0 };
            this.showFamily();
        } else if (action === 'modes') {
            this.enter();
        }
    }

    showPractice() {
        this.show('practice', '<div class="phonics-finale"><h2 tabindex="-1">Choose a family</h2><div class="phonics-practice">' +
            PHONICS_FAMILIES.map((family, i) => '<button class="phonics-soft" data-phonics-action="practice-' + i + '"><span aria-hidden="true">' +
                family.icon + '</span> -' + family.ending + '</button>').join('') + '</div></div>');
    }

    showFinished() {
        this.show('finished', '<div class="phonics-finale"><span class="phonics-final-icon" aria-hidden="true">🏆</span>' +
            '<h2 tabindex="-1">Rhyming star!</h2><p>' + PHONICS_FAMILIES.length + ' families · ' + PHONICS_FAMILY_WORD_COUNT +
            ' words</p><div class="phonics-page-actions"><button class="phonics-cta" data-phonics-action="replay">Replay</button>' +
            '<button class="phonics-soft" data-phonics-action="practice">Practice</button>' +
            '<button class="phonics-soft" data-phonics-action="modes">Phonics modes</button></div></div>');
        this.narrator().playFamilySequence(['family/complete']);
        this.shop.celebrate(this.panel, true);
    }

    gameplayCallbacks() {
        this.headerShop.hidden = false;
        this.lesson.hidden = !this.activeFamily;
        this.gameplay.dataset.family = this.activeFamily ? 'true' : 'false';
        this.shop.applyEquipment();
        if (!this.activeFamily) return this.sharedCallbacks();
        return {
            ...this.sharedCallbacks(),
            getFamilyEquation: () => {
                const cursor = this.practice ?? this.progress;
                return getFamilyEquation(this.activeFamily, this.activeFamily.words[cursor.word]);
            },
            onFamilyRound: (equation) => this.showLesson(equation),
            onWordSolved: (word) => this.completeWord(word)
        };
    }

    sharedCallbacks() {
        return {
            isSuspended: () => this.shop.isOpen,
            onPhonicsPoints: (points) => this.shop.recordStandalonePoints(points),
            onPhonicsCelebrate: () => this.shop.celebrate(this.gameplay)
        };
    }

    showLesson(equation) {
        const { familyEnding, onset } = equation;
        const cursor = this.practice ?? this.progress;
        document.getElementById('phonicsFamilyCounter').textContent =
            '–' + familyEnding + ' family · ' + (cursor.word + 1) + ' of ' + this.activeFamily.words.length;
        this.lesson.dataset.hasOnset = String(Boolean(onset));
        document.getElementById('phonicsOnset').textContent = onset;
        document.getElementById('phonicsOnset').hidden = !onset;
        document.getElementById('phonicsJoin').hidden = !onset;
        document.getElementById('phonicsRime').textContent = familyEnding;
        document.getElementById('phonicsLessonWord').textContent = equation.word === 'SAM' ? 'Sam' : equation.word;
    }

    completeWord(word) {
        const previous = this.practice ?? this.progress;
        const next = advanceFamily(previous, word);
        if (next === previous) return null;
        const complete = next.family !== previous.family;
        const practiced = Boolean(this.practice);
        if (!practiced) this.saveProgress(next);
        else if (!complete) this.practice = next;
        if (!complete) return null;
        const family = PHONICS_FAMILIES[previous.family];
        if (!practiced) {
            this.shop.recordStandalonePoints(PHONICS_FAMILY_REWARD);
            window.LAHSPointsBridge?.awardPoints(PHONICS_FAMILY_REWARD, {
                label: 'Word family completed', meta: { ending: family.ending, gameMode: 'word-family' }
            });
        }
        return () => this.celebrateFamily(family, practiced);
    }

    celebrateFamily(family, practiced) {
        this.activeFamily = null;
        this.practice = null;
        this.show('celebrate', '<div class="phonics-finale"><span class="phonics-final-icon" aria-hidden="true">' +
            family.icon + '</span><h2 tabindex="-1">You did it!</h2><p>You finished the <strong>-' + family.ending +
            '</strong> family.</p>' + (practiced ? '' : '<p class="phonics-step">+' + PHONICS_FAMILY_REWARD + ' points</p>') +
            '<div class="phonics-page-actions"><button class="phonics-cta" data-phonics-action="' + (practiced ? 'practice' : 'next') +
            '">' + (practiced ? 'Practice again' : this.progress.family === PHONICS_FAMILIES.length ? 'See my achievement' : 'Next family') +
            '</button></div></div>');
        const message = this.narrator().playFamilySequence(['family/finish/' + family.ending.toLowerCase()]);
        this.shop.celebrate(this.panel, true);
        if (!practiced) {
            const screen = this.panel.firstElementChild;
            message.finally(() => setTimeout(() => {
                if (this.view === 'celebrate' && this.panel.firstElementChild === screen
                    && this.game.currentPage === 'phonicsLanding' && !this.shop.isOpen) this.showFamily();
            }, 1000));
        }
    }
}
