export function normalizeIsbn13(value: string): string | null {
  const digits = value.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (!/^97[89]\d{10}$/.test(digits)) return null;

  const sum = digits
    .slice(0, 12)
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return check === Number(digits[12]) ? digits : null;
}

export function normalizeIsbn10(value: string): string | null {
  const digits = value.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (!/^\d{9}[\dX]$/.test(digits)) return null;

  const sum = digits
    .split('')
    .reduce(
      (total, digit, index) => total + (digit === 'X' ? 10 : Number(digit)) * (10 - index),
      0,
    );
  return sum % 11 === 0 ? digits : null;
}

export function isbn10To13(isbn10: string): string | null {
  const base = `978${isbn10.slice(0, 9)}`;
  const sum = base
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  const check = (10 - (sum % 10)) % 10;
  return `${base}${check}`;
}
