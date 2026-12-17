/** Fixed-capacity FIFO that overwrites the oldest item when full. */
export class RingBuffer<T> {
  #items: (T | null)[];
  #head = 0;
  #size = 0;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new RangeError("Ring buffer capacity must be a positive integer");
    }
    this.#items = Array.from({ length: capacity }, () => null);
  }

  get size(): number {
    return this.#size;
  }

  push(item: T): void {
    const capacity = this.#items.length;
    this.#items[(this.#head + this.#size) % capacity] = item;
    if (this.#size === capacity) {
      this.#head = (this.#head + 1) % capacity;
    } else {
      this.#size++;
    }
  }

  first(): T | null {
    return this.#size === 0 ? null : this.#items[this.#head];
  }

  last(): T | null {
    if (this.#size === 0) return null;
    return this.#items[(this.#head + this.#size - 1) % this.#items.length];
  }

  shift(): T | null {
    if (this.#size === 0) return null;
    const item = this.#items[this.#head];
    this.#items[this.#head] = null;
    this.#head = (this.#head + 1) % this.#items.length;
    this.#size--;
    return item;
  }
}
