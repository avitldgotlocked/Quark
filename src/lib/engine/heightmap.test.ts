import { describe, expect, it } from "vitest";
import { HeightMap } from "./heightmap";

describe("HeightMap", () => {
  it("finds offsets and lines", () => {
    const map = new HeightMap(5, 10);
    expect(map.total).toBe(50);
    expect(map.offsetOf(1)).toBe(0);
    expect(map.offsetOf(3)).toBe(20);
    expect(map.lineAtY(0)).toBe(1);
    expect(map.lineAtY(19.9)).toBe(2);
    expect(map.lineAtY(20)).toBe(3);
    expect(map.lineAtY(999)).toBe(5);
  });

  it("skips hidden lines", () => {
    const map = new HeightMap(5, 10);
    map.set(2, 0);
    map.set(3, 0);
    expect(map.total).toBe(30);
    expect(map.lineAtY(10)).toBe(4);
    expect(map.offsetOf(4)).toBe(10);
  });

  it("splices lines in and out", () => {
    const map = new HeightMap(4, 10);
    map.set(4, 30);
    map.splice(2, 1, 3, 10);
    expect(map.length).toBe(6);
    expect(map.total).toBe(80);
    expect(map.get(6)).toBe(30);
    map.splice(1, 5, 0, 10);
    expect(map.length).toBe(1);
    expect(map.total).toBe(30);
  });
});
