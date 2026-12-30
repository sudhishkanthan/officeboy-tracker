import assert from 'node:assert/strict';
import {officeAddress,officeUrl,companyMatches} from '../src/utils/lan-address.ts';

const virtual={ip:'192.168.56.1',iface:'Ethernet 2',netmask:'255.255.255.0'};
const wifi={ip:'192.168.3.107',iface:'WiFi',netmask:'255.255.255.0'};
const vpn={ip:'10.22.4.1',iface:'vEthernet',netmask:'255.255.252.0'};
assert.equal(officeAddress([virtual,wifi]),wifi.ip);
assert.equal(officeAddress([virtual,wifi],'192.168.3.110'),wifi.ip);
assert.equal(officeAddress([vpn,wifi]),wifi.ip);
assert.equal(officeAddress([wifi,vpn],'::ffff:10.22.7.99'),vpn.ip);
assert.equal(officeAddress([virtual,wifi],'','::ffff:192.168.56.1'),virtual.ip);
assert.equal(officeAddress([virtual]),virtual.ip);
assert.equal(officeAddress([]),'127.0.0.1');
assert.equal(officeUrl('192.168.3.107'),'http://192.168.3.107:3000');
assert.equal(officeUrl(' http://172.16.0.9:3011/ '),'http://172.16.0.9:3011');
for (const bad of ['10.0.0.300','10.0.0.01','192.168.0.2:0','10.1.1.1:66000','10.0.0.1@evil.invalid','8.8.8.8','file:///x','http://10.1.2.3/path','']) {
  assert.equal(officeUrl(bad),'');
}
const host={isHostConfigured:true,companyCode:'SUDH-3137',previousCompanyCodes:['OLD']};
assert(companyMatches(host,'sudh-3137'));
assert(companyMatches(host,'old'));
assert(!companyMatches(host,'unknown'));
assert(!companyMatches({...host,isHostConfigured:false},'SUDH-3137'));
assert(!companyMatches({isHostConfigured:false,companyCode:''},''));
