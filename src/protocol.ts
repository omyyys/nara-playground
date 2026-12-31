export type Mode = 'interpreter' | 'compiler' | 'narai'
export type Command = 'eval' | ':clear' | ':stack' | ':type' | ':info'

export interface Session {
  globals: Record<string, number | bigint>
  memory: Blob
  stack: string
}

export interface Run {
  id: number
  mode: Mode
  source: string
  stdin: string
  base: string
  command?: Command
  session?: Session
}

export type Reply = { id: number } & (
  | { type: 'compiling' }
  | { type: 'running', compileMs?: number }
  | { type: 'output', stdout: string, stderr: string }
  | { type: 'exit', code: number, elapsedMs: number, session?: Session }
  | { type: 'failure', message: string, elapsedMs?: number }
)
