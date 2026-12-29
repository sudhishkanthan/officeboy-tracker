export function generateCompanyCodeFromName(name: string): string {
  const letters = (name || '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
  const prefix = (letters.length >= 4 ? letters.slice(0, 4) : (letters + 'WORK').slice(0, 4));
  const randNum = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${randNum}`;
}
