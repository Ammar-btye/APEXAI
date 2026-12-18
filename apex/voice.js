export class Voice {
  constructor(synth, make = text => new SpeechSynthesisUtterance(text)) {
    this.synth = synth;
    this.make = make;
    this.level = 2;
  }

  stop() {
    clearTimeout(this.timer);
    this.active?.clip?.pause();
    this.active = null;
    this.synth?.cancel();
  }

  play(event) {
    if (!this.synth || !this.level || (this.level === 1 && event.priority < 2) ||
        event.seconds < event.text.split(' ').length * .36 + .4 ||
        this.active?.priority > event.priority) return;
    this.stop();
    this.active = event;
    const finish = () => {
      if (this.active === event) {
        clearTimeout(this.timer);
        this.active = null;
      }
    };
    const started = () => { if (this.active === event) event.onStart?.(); };
    const synthesize = () => {
      if (this.active !== event) return;
      const line = this.make(event.text);
      line.onstart = started;
      line.onend = finish;
      line.onerror = () => {
        if (this.active === event) event.onError?.();
        finish();
      };
      this.synth.speak(line);
    };
    this.timer = setTimeout(() => this.stop(), event.seconds * 1000);
    if (event.clip) {
      event.clip.currentTime = 0;
      event.clip.onplaying = started;
      event.clip.onended = finish;
      event.clip.play().catch(synthesize);
    } else synthesize();
  }
}
