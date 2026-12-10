import { powerMonitor, type WebContents } from 'electron'
import { captureRuntimeTask, recordRuntimeEvent } from './runtimeLog'

let sleeping = false
let generation = 0
export const inputPowerGeneration = (): number => generation
export const canContinueInput = (started: number): boolean => !sleeping && started === generation

export function registerSystemPower(getHome: () => WebContents | null): void {
  function transition(signal: 'lock-screen' | 'unlock-screen' | 'suspend' | 'resume'): void {
    if (signal === 'suspend' && !sleeping) generation++
    if (signal === 'suspend' || signal === 'resume') sleeping = signal === 'suspend'
    recordRuntimeEvent({
      ...captureRuntimeTask(),
      group: 'client',
      step: 'system.power',
      phase: signal.replace('-', '_').toUpperCase()
    })
    if (signal === 'suspend' || signal === 'resume') {
      const home = getHome()
      if (home && !home.isDestroyed()) home.send('app:power-transition', signal)
    }
  }
  powerMonitor.on('lock-screen', () => transition('lock-screen'))
  powerMonitor.on('unlock-screen', () => transition('unlock-screen'))
  powerMonitor.on('suspend', () => transition('suspend'))
  powerMonitor.on('resume', () => transition('resume'))
}
