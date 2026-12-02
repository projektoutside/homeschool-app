import { VOICE_LIBRARY } from '../js/voice-manifest.js';

const lessons = [
  { title: 'Earn your first points', animal: 'beaver', map: 'reserve-birch', view: 'menu', action: 'Go to the quiz menu' },
  { title: 'Adopt an animal', animal: 'bee', map: 'reserve-meadow', view: 'adopt', action: 'Browse animals' },
  { title: 'Choose a forever home', animal: 'bee', map: 'reserve-meadow', view: 'inventory', action: 'Open my inventory' },
  { title: 'Meet your neighbors', animal: 'woodpecker', map: 'reserve-birch', view: 'visit', action: 'Visit my habitats' },
  { title: 'Bring in visitors', animal: 'moose', map: 'reserve-birch', view: 'maps', showRating: true, action: 'See my zoo rating' },
  { title: 'Open new maps', animal: 'butterfly', map: 'reserve-meadow', view: 'maps', action: 'See my maps' },
  { title: 'Trade with care', animal: 'beaver', map: 'reserve-birch', view: 'inventory', action: 'Open my inventory' },
];

export class ZooTour {
  constructor(zoo, toggleSound) {
    this.zoo = zoo;
    this.audio = zoo.audio;
    this.dialog = zoo.screen.querySelector('#zooTour');
    const signal = zoo.events.signal;
    this.step = 0;
    this.playRequest = 0;

    this.dialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.close();
    }, { signal });
    this.dialog.addEventListener('click', event => {
      const action = event.target.closest('[data-tour]')?.dataset.tour;
      switch (action) {
        case 'close': this.close(); break;
        case 'back': this.show(this.step - 1); break;
        case 'next':
          if (this.step < lessons.length - 1) this.show(this.step + 1);
          else { this.close(); this.step = 0; }
          break;
        case 'replay': this.narrate(); break;
        case 'sound':
          toggleSound();
          this.syncSound();
          this.narrate();
          break;
        case 'try': this.tryLesson(); break;
      }
    }, { signal });
  }

  open() {
    if (this.dialog.open) return;
    this.dialog.showModal();
    this.show(this.step);
  }

  close() {
    if (!this.dialog.open) return;
    this.playRequest++;
    this.audio.cancel();
    this.dialog.close();
    this.zoo.screen.querySelector('#zooTourOpen').focus({ preventScroll: true });
  }

  show(index) {
    this.step = index;
    const lesson = lessons[index];
    const find = selector => this.dialog.querySelector(selector);
    find('.tour-scenery').style.backgroundImage = `url("zoo/art/${lesson.map}.webp")`;
    find('.tour-scenery span').style.backgroundImage = `url("zoo/art/${lesson.animal}.webp")`;
    find('#tourProgress').textContent = `Zoo guide · ${index + 1} of ${lessons.length}`;
    find('#tourHeading').textContent = lesson.title;
    find('#tourCaption').textContent = VOICE_LIBRARY.zooTour[index].script.replace(/^\[[^\]]+\]\s*/, '');
    find('[data-tour="try"]').textContent = lesson.action;
    find('[data-tour="back"]').disabled = index === 0;
    find('[data-tour="next"]').textContent = index === lessons.length - 1 ? 'Finish' : 'Next';
    this.syncSound();
    find('#tourHeading').focus({ preventScroll: true });
    this.dialog.scrollTop = 0;
    this.narrate();
  }

  syncSound() {
    const on = this.audio.enabled;
    const sound = this.dialog.querySelector('[data-tour="sound"]');
    sound.textContent = on ? 'Voice on' : 'Voice off';
    sound.setAttribute('aria-pressed', String(on));
    this.dialog.querySelector('[data-tour="replay"]').disabled = !on;
  }

  async narrate() {
    const request = ++this.playRequest;
    const status = this.dialog.querySelector('.tour-feedback');
    status.textContent = '';
    if (!this.audio.enabled) return;
    const played = await this.audio.playSequence([VOICE_LIBRARY.zooTour[this.step]]);
    if (request === this.playRequest && this.dialog.open && !played) {
      status.textContent = 'Tap Listen again to hear this page.';
    }
  }

  tryLesson() {
    const { view, showRating } = lessons[this.step];
    if (view !== 'menu' && (!this.zoo.ready || this.zoo.busy)) {
      this.dialog.querySelector('.tour-feedback').textContent = 'Your zoo is still getting ready. You can keep reading.';
      return;
    }
    this.close();
    const target = view === 'menu' ? this.zoo.screen.querySelector('#zooBack')
      : this.zoo.screen.querySelector(`.zoo-navigation [data-view="${view}"]`);
    target.click();
    if (view !== 'menu') {
      if (showRating) {
        const rating = this.zoo.screen.querySelector('.zoo-rating');
        if (rating) { rating.open = true; rating.querySelector('summary').focus(); return; }
      }
      target.focus();
    }
  }
}
