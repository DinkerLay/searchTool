import test from 'node:test'
import assert from 'node:assert/strict'

import { buildCaptchaEnvelope } from '../../../src/extensions/discovery/shared/captcha.ts'

test('builds a machine-readable captcha envelope', () => {
  const envelope = buildCaptchaEnvelope({
    engine: 'google',
    action: 'search',
    verifyUrl: 'https://www.google.com/sorry/index',
    verifyPartition: 'persist:search-google',
    verifyProxyMode: 'system',
    message: 'Human verification required',
  })

  assert.equal(envelope.ok, false)
  assert.equal(envelope.reason, 'captcha_required')
  assert.equal(envelope.engine, 'google')
  assert.equal(envelope.action, 'search')
  assert.equal(envelope.verify_url, 'https://www.google.com/sorry/index')
  assert.equal(envelope.verify_partition, 'persist:search-google')
  assert.equal(envelope.verify_proxy_mode, 'system')
  assert.equal(envelope.message, 'Human verification required')
})

test('preserves fetch verification partition and proxy mode', () => {
  const envelope = buildCaptchaEnvelope({
    engine: 'fetch',
    action: 'read',
    verifyUrl: 'https://www.cnn.com/challenge',
    verifyPartition: 'persist:discovery-fetch-browser',
    verifyProxyMode: 'system',
    message: 'Human verification required before the page content can be fetched.',
  })

  assert.equal(envelope.engine, 'fetch')
  assert.equal(envelope.action, 'read')
  assert.equal(envelope.verify_partition, 'persist:discovery-fetch-browser')
  assert.equal(envelope.verify_proxy_mode, 'system')
  assert.equal(envelope.message, 'Human verification required before the page content can be fetched.')
})
