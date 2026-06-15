import test from 'node:test'
import assert from 'node:assert/strict'

import { buildCaptchaEnvelope } from '../../../src/extensions/discovery/shared/captcha.ts'

test('builds a machine-readable captcha envelope', () => {
  const envelope = buildCaptchaEnvelope({
    engine: 'google',
    action: 'search',
    verifyUrl: 'https://www.google.com/sorry/index',
    message: 'Human verification required',
  })

  assert.equal(envelope.ok, false)
  assert.equal(envelope.reason, 'captcha_required')
  assert.equal(envelope.engine, 'google')
  assert.equal(envelope.action, 'search')
  assert.equal(envelope.verify_url, 'https://www.google.com/sorry/index')
  assert.equal(envelope.message, 'Human verification required')
})
