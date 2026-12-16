import assert from 'node:assert/strict';
import test from 'node:test';
import { detectLanguage, formatBytes, isSafeHttpUrl } from '../src/utils/format.ts';

test('formatBytes formats bytes, kilobytes, and megabytes', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2 KB');
  assert.equal(formatBytes(3 * 1024 * 1024), '3.0 MB');
});

test('isSafeHttpUrl allows http/https and rejects javascript or malformed URLs', () => {
  assert.equal(isSafeHttpUrl('https://mbct.example/species'), true);
  assert.equal(isSafeHttpUrl('http://localhost:4280/test'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);
  assert.equal(isSafeHttpUrl('not a url'), false);
  assert.equal(isSafeHttpUrl(null), false);
});

test('detectLanguage detects Tamil script and defaults to English', () => {
  assert.equal(detectLanguage('Tell me about sea turtles'), 'english');
  assert.equal(detectLanguage('கடல் ஆமைகள் பற்றி சொல்லுங்கள்'), 'tamil');
});
