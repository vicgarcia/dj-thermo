// the monospace stack for canvas text, which can't read css variables; index.css has the same
// stack as --mono. the macOS fonts come first so macOS screens and exports look as they always
// have; windows gets Cascadia Mono or Consolas rather than the generic monospace
export const MONO_FONT = "ui-monospace, Menlo, 'Cascadia Mono', Consolas, monospace"
