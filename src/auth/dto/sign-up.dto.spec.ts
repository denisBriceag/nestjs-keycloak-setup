import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { SignUpDto } from './sign-up.dto';

const valid = {
  email: 'User@Example.com ',
  password: 'StrongPassword123!',
  name: 'Anastasia',
  role: 'LANDLORD',
  language: 'en',
  defaultCurrency: 'EUR',
  country: 'Moldova',
  timezone: 'Europe/Chisinau',
};

async function errorsFor(input: Record<string, unknown>) {
  return validate(plainToInstance(SignUpDto, input));
}

describe('SignUpDto', () => {
  it('accepts a valid payload and normalizes the email', async () => {
    const dto = plainToInstance(SignUpDto, valid);
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.email).toBe('user@example.com');
  });

  it('accepts a minimal payload (email + password only)', async () => {
    await expect(
      errorsFor({ email: 'a@b.co', password: 'StrongPassword123!' }),
    ).resolves.toHaveLength(0);
  });

  it('rejects a weak password', async () => {
    const errors = await errorsFor({ ...valid, password: 'weakpass' });
    expect(errors.some((e) => e.property === 'password')).toBe(true);
  });

  it('rejects an invalid role', async () => {
    const errors = await errorsFor({ ...valid, role: 'SUPERUSER' });
    expect(errors.some((e) => e.property === 'role')).toBe(true);
  });

  it('rejects a lowercase currency code', async () => {
    const errors = await errorsFor({ ...valid, defaultCurrency: 'eur' });
    expect(errors.some((e) => e.property === 'defaultCurrency')).toBe(true);
  });

  it('rejects an unsupported language', async () => {
    const errors = await errorsFor({ ...valid, language: 'xx' });
    expect(errors.some((e) => e.property === 'language')).toBe(true);
  });
});
