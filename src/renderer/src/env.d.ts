import type { ThermoApi } from '@shared/ipc.ts'

declare global {
  interface Window {
    thermo: ThermoApi
  }
}
