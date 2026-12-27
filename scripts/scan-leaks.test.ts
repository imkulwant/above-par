import { expect, test } from 'vitest'
import { findLeaks } from './scan-leaks.mjs'

const file = (path: string, content: string | Uint8Array) => ({
  path,
  bytes:
    typeof content === 'string' ? new TextEncoder().encode(content) : content,
})

const BIN = 'data/latest.0123456789abcdef.bin'
const manifest = JSON.stringify({
  schemaVersion: 1,
  generatedAt: '2026-12-24T11:47:00.000Z',
  salt: 'AQEBAQEBAQEBAQEBAQEBAQ==',
  iterations: 600000,
  files: { latest: 'latest.0123456789abcdef.bin' },
})
const clean = [
  file('index.html', '<!doctype html><title>Above Par</title>'),
  file('assets/a.js', 'const a={symbol:b,close:c};console.log("Today")'),
  file('data/manifest.json', manifest),
  file(BIN, new Uint8Array([2, 2, 2, 0x88, 0x10, 0x01])),
]

test('clean input has no leaks', () => {
  expect(findLeaks(clean, ['ALFA', 'BETA'])).toEqual([])
})

test.each([
  [
    [file('data/probe.json', '{}')],
    [],
    'data/probe.json: only the manifest and encrypted files belong here',
  ],
  [
    [
      file(
        'data/manifest.json',
        JSON.stringify({ ...JSON.parse(manifest), rows: [] }),
      ),
    ],
    [],
    'data/manifest.json: unexpected field rows',
  ],
  [[file(BIN, '{"rows":[]}')], [], `${BIN}: not encrypted`],
  [
    [file(BIN, new Uint8Array([0x1f, 0x8b, 8, 0]))],
    [],
    `${BIN}: not encrypted`,
  ],
  [[file('assets/a.js', 'x={"avgR": 0.08}')], [], 'assets/a.js: readable data'],
  [
    [file('assets/a.js', 'x=["ALFA","BETA"]')],
    ['ALFA', 'BETA'],
    'assets/a.js: a list of stocks',
  ],
])('finds %#', (files, symbols, expected) => {
  expect(findLeaks(files, symbols)).toEqual([expected])
})

test('one symbol, or symbols shorter than three letters, are no list', () => {
  expect(
    findLeaks(
      [file('assets/a.js', 'x=["ALFA","LT","M"]')],
      ['ALFA', 'LT', 'M'],
    ),
  ).toEqual([])
})

test('looks inside every text file, also outside assets', () => {
  expect(
    findLeaks([file('index.html', '<script>{"timeQ":[1]}</script>')], []),
  ).toEqual(['index.html: readable data'])
})

test('skips .git', () => {
  expect(
    findLeaks([file('data/.git/config', '{"symbol":"ALFA"}')], []),
  ).toEqual([])
})
