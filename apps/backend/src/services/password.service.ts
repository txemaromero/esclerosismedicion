import bcrypt from 'bcrypt';

export class PasswordService {
  /** Hash compared when the user does not exist, so both cases take the same time. */
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly cost: number) {}

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.cost);
  }

  verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  /** Burns the same CPU time as a real comparison and always fails. */
  async verifyAgainstDummy(plain: string): Promise<false> {
    this.dummyHash ??= bcrypt.hash('dummy-password-for-timing', this.cost);
    await bcrypt.compare(plain, await this.dummyHash);
    return false;
  }
}
