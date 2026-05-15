export const CAPTCHA_PATTERNS = [
  /captcha/i,
  /unusual traffic/i,
  /verify you are human/i,
  /安全验证/,
  /验证码/,
]

export function hasCaptchaText(text: string): boolean {
  return CAPTCHA_PATTERNS.some(pattern => pattern.test(text))
}

