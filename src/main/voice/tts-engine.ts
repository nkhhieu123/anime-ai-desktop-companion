import { execFile, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import type { TtsSettings, TtsVoice } from '@shared/tts';

type Playback = Pick<TtsSettings, 'voice' | 'rate' | 'volume'>;

export interface TtsEngine {
  listVoices(): Promise<TtsVoice[]>;
  speak(text: string, settings: Playback): Promise<void>;
  stop(): void;
}

// Only this fixed program reaches -Command. JSON over standard input carries
// voice names and plain text, including quotes, Unicode and PowerShell syntax.
const SAPI_SCRIPT = `
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -AssemblyName System.Speech
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
  if ($request.action -eq 'voices') {
    $voices = @($synth.GetInstalledVoices() | Where-Object Enabled | ForEach-Object {
      @{ name = $_.VoiceInfo.Name; locale = $_.VoiceInfo.Culture.Name }
    })
    [Console]::Out.Write((ConvertTo-Json -InputObject $voices -Compress))
  } else {
    if ($request.silent) { $synth.SetOutputToNull() }
    $synth.SelectVoice([string]$request.voice)
    $synth.Rate = [int]$request.rate
    $synth.Volume = [int]$request.volume
    $synth.Speak([string]$request.text)
  }
} finally {
  $synth.Dispose()
}
`;

export class SapiTtsEngine implements TtsEngine {
  private playback: ChildProcess | null = null;
  private readonly children = new Set<ChildProcess>();

  constructor(private readonly output: 'device' | 'silent' = 'device') {}

  private run(request: { action: 'voices' } | ({ action: 'speak'; text: string; silent: boolean } & Playback)): Promise<string> {
    if (process.platform !== 'win32') return Promise.reject(new Error('Windows SAPI unavailable'));
    const executable = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    return new Promise((resolve, reject) => {
      const child = execFile(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', SAPI_SCRIPT], {
        windowsHide: true, shell: false, encoding: 'utf8', maxBuffer: 256 * 1024,
        // Include first-use startup latency and allow slower voices to finish longer replies.
        timeout: request.action === 'voices' ? 15_000 : Math.min(3 * 3600_000, 30_000 + request.text.length * 1000),
      }, (error, stdout) => {
        this.children.delete(child);
        if (this.playback === child) this.playback = null;
        if (error) reject(new Error('Windows speech process failed'));
        else resolve(stdout);
      });
      this.children.add(child);
      if (request.action === 'speak') this.playback = child;
      // A process stopped during a large write may close its pipe first.
      child.stdin?.on('error', () => child.kill());
      child.stdin?.end(JSON.stringify(request), 'utf8');
    });
  }

  async listVoices(): Promise<TtsVoice[]> {
    const value: unknown = JSON.parse(await this.run({ action: 'voices' }));
    if (!Array.isArray(value)) throw new Error('Unexpected Windows speech response');
    return value.filter((voice): voice is TtsVoice =>
      !!voice && typeof voice.name === 'string' && typeof voice.locale === 'string');
  }

  async speak(text: string, settings: Playback): Promise<void> {
    this.stop();
    await this.run({ action: 'speak', text, ...settings, silent: this.output === 'silent' });
  }

  stop(): void {
    this.playback?.kill();
    this.playback = null;
  }

  dispose(): void {
    for (const child of this.children) child.kill();
  }
}
