// Uniform slots keep the last, partially used slot at full size. The host
// resolves the fraction to a valid value (or rejects the unused part).
export class UniformAxis {
  constructor(readonly count: number, readonly size: number) {}

  edge(index: number): number {
    return index * this.size
  }

  hit(pixel: number): { index: number, fraction: number } | null {
    if (!(pixel >= 0 && pixel < this.edge(this.count) && Number.isFinite(this.size))) {
      return null
    }

    // Division can round to either side of an exact multiplied edge.
    let index = Math.floor(pixel / this.size)
    if (pixel < this.edge(index)) {
      index -= 1
    } else if (pixel >= this.edge(index + 1)) {
      index += 1
    }

    return {
      index,
      fraction: Math.min(1 - Number.EPSILON / 2, (pixel - this.edge(index)) / this.size),
    }
  }
}
