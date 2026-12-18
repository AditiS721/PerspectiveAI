import { it, expect } from "vitest";
import { toggle, zoom } from "./state";
it("keeps pixels aligned at the pointer", () => {
  expect((50 - zoom(-30, 2, 4, 50)) / 4).toBe(40);
});
it("restores an overlay without mutating the original selection", () => {
  const v = ["Artwork", "Edges"];
  expect(toggle(toggle(v, "Edges"), "Edges")).toEqual(v);
  expect(v.length).toBe(2);
});
