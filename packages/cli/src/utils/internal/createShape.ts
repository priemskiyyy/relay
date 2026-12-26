import type { Shape } from "src/types/internal/Shape";

export const createShape = (): Shape => ({
  seen: 0,
  hasNull: false,
  hasNumber: false,
  hasBoolean: false,
  texts: [],
  items: null,
  objects: null,
});
