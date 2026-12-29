import { existsSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

if (process.platform !== 'win32') throw Error('Windows is required for the desktop collector build.');
const compiler = ['Framework64','Framework'].map(dir =>
  join(process.env.SystemRoot || 'C:\\Windows','Microsoft.NET',dir,'v4.0.30319','csc.exe')).find(p => existsSync(p));
if (!compiler) throw Error('Install the .NET Framework C# compiler before packaging.');
const output = 'electron/telemetry-collector.exe';
rmSync(output,{force:true});
execFileSync(compiler,['/nologo','/target:exe','/out:'+output,'electron/TelemetryCollector.cs'],{stdio:'inherit'});
if (!statSync(output).size) throw Error('Collector output is empty.');
