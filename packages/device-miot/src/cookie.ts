export class CookieJar {
  private readonly cookies = new Map<string, string>();

  setFromHeaders(headers: Headers): void {
    const values = headers.getSetCookie?.() ?? [];
    if (values.length === 0) {
      const raw = headers.get('set-cookie');
      if (raw) {
        values.push(...raw.split(/,(?=[^;,]+=)/));
      }
    }

    for (const value of values) {
      const [pair] = value.split(';');
      const separator = pair?.indexOf('=') ?? -1;
      if (!pair || separator <= 0) {
        continue;
      }
      const name = pair.slice(0, separator).trim();
      const cookieValue = pair.slice(separator + 1).trim();
      if (cookieValue) {
        this.cookies.set(name, cookieValue);
      } else {
        this.cookies.delete(name);
      }
    }
  }

  set(name: string, value: string): void {
    this.cookies.set(name, value);
  }

  get(name: string): string | undefined {
    return this.cookies.get(name);
  }

  require(name: string): string {
    const value = this.cookies.get(name);
    if (!value) {
      throw new Error(`缺少小米 Cookie: ${name}`);
    }
    return value;
  }

  header(): string {
    return Array.from(this.cookies.entries())
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
  }

  clear(): void {
    this.cookies.clear();
  }
}
