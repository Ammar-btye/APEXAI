export class Voice {
  constructor(synth, make = text => new SpeechSynthesisUtterance(text)) {
    this.synth = synth;
    this.make = make;
    this.level = 2;
  }

  stop() {
    clearTimeout(this.timer);
    this.active = null;
    this.synth?.cancel();
  }

  play(event) {
    if (!this.synth || !this.level || (this.level === 1 && event.priority < 2) ||
        event.seconds < event.text.split(' ').length * .36 + .4 ||
        this.active?.priority > event.priority) return;
    this.stop();
    const line = this.make(event.text);
    this.active = event;
    line.onend = line.onerror = () => {
      if (this.active === event) {
        clearTimeout(this.timer);
        this.active = null;
      }
    };
    this.timer = setTimeout(() => this.stop(), event.seconds * 1000);
    this.synth.speak(line);
  }
}
