// Critically damped spring, exact solution so any frame time is stable.
// A spring keeps its velocity when the goal moves, which is what makes
// interrupted motion read as one continuous gesture.
export class Spring {
  v = 0;
  constructor(
    public x: number,
    public goal: number,
    public omega: number,
  ) {}

  step(dt: number): void {
    const d = this.x - this.goal;
    const k = Math.exp(-this.omega * dt);
    const j = this.v + this.omega * d;
    this.x = this.goal + (d + j * dt) * k;
    this.v = (this.v - j * this.omega * dt) * k;
    if (Math.abs(this.x - this.goal) < 1e-4 && Math.abs(this.v) < 1e-3) {
      this.x = this.goal;
      this.v = 0;
    }
  }

  get settled(): boolean {
    return this.x === this.goal && this.v === 0;
  }
}
