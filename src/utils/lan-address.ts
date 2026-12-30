type Adapter = { ip:string; iface:string; netmask?:string };

function privateIp(ip: string) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
}

function sameSubnet(adapter: Adapter, peer: string) {
  if (!adapter.netmask || !peer) return false;
  const mask = adapter.netmask.split('.').map(Number);
  const other = peer.split('.').map(Number);
  return mask.length === 4 && other.length === 4 && mask.some(Boolean) &&
    adapter.ip.split('.').every((n,i) => (Number(n) & mask[i]) === (other[i] & mask[i]));
}

// A socket's actual local endpoint wins. For UDP prefer the peer's subnet.
// Keep virtual interfaces available when they are the office's only route.
export function officeAddress(adapters:Adapter[], peer = '', local = '') {
  const endpoint = local.replace(/^::ffff:/,'');
  if (adapters.some(a => a.ip === endpoint)) return endpoint;
  const score = (a:Adapter) =>
    (sameSubnet(a,peer.replace(/^::ffff:/,'')) ? 100 : 0) +
    (privateIp(a.ip) ? 10 : 0) -
    (/virtual|vmware|vbox|vethernet|hyper-v|host.only|docker|wsl|loopback/i.test(a.iface) ? 25 : 0) -
    (a.ip === '192.168.56.1' ? 15 : 0) -
    (a.ip.startsWith('169.254.') ? 50 : 0);
  return [...adapters].sort((a,b)=>score(b)-score(a))[0]?.ip || '127.0.0.1';
}

export function officeUrl(value:string) {
  const match = /^(?:http:\/\/)?(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?\/?$/i.exec(value.trim());
  if (!match || !privateIp(match[1]) ||
    match[1].split('.').some(n => Number(n)>255 || String(Number(n))!==n)) return '';
  const port = Number(match[2] || 3000);
  return port >= 1 && port <= 65535 ? 'http://' + match[1] + ':' + port : '';
}

export function companyMatches(host:any, code:string) {
  return !!code && host?.isHostConfigured === true && !!host.companyCode &&
    [host.companyCode,...(Array.isArray(host.previousCompanyCodes)?host.previousCompanyCodes:[])]
      .some(c=>typeof c==='string' && c.trim().toUpperCase()===code.trim().toUpperCase());
}
