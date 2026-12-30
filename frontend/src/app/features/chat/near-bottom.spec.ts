import { isNearBottom } from './near-bottom';

describe('isNearBottom', () => {
  it.each([
    [600, true],
    [530, true],
    [500, false],
    [0, false],
  ])('scrollTop %i of 600 → %s', (scrollTop, expected) => {
    expect(isNearBottom({ scrollTop, scrollHeight: 1000, clientHeight: 400 })).toBe(expected);
  });

  it('is true when everything fits', () => {
    expect(isNearBottom({ scrollTop: 0, scrollHeight: 300, clientHeight: 400 })).toBe(true);
  });
});
