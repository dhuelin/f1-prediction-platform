import { expect, test } from 'vitest'
import { surname } from './surname'

test.each([
  ['Andrea Kimi Antonelli', 'Antonelli'],
  ['Nyck de Vries', 'de Vries'],
  ['Carlos Sainz Jr.', 'Sainz Jr.'],
  ['Zhou', 'Zhou'],
])('%s is %s', (name, expected) => expect(surname(name)).toBe(expected))
