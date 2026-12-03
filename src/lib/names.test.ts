import { expect, test } from 'vitest';
import { parseNames } from './names';

test('guest names: comma or line separated, one word is fine, same name is flagged', () => {
  expect(parseNames(' Tuấn,  Hùng ,\nLan ;', [])).toEqual({ names: ['Tuấn', 'Hùng', 'Lan'], dupes: [] });
  expect(parseNames('tuấn, Mai, mai', ['Tuấn'])).toEqual({ names: ['Mai'], dupes: ['tuấn', 'mai'] });
  expect(parseNames(' , ', [])).toEqual({ names: [], dupes: [] });
});
