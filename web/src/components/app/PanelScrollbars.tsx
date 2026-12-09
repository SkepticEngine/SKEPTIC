/**
 * Slim scrollbars without arrow buttons for the one-screen panels (.fit-body), instead of
 * the default Windows bar with ▲▼. Written as a plain <style> because the project's CSS
 * pipeline (Tailwind / Lightning CSS) drops ::-webkit-scrollbar rules from globals.css.
 * Chrome, Edge and Safari use these rules; Firefox gets its own thin bar.
 */
const CSS = `
@media (min-width: 1100px) and (min-height: 740px) {
  .fit-panel > .fit-body::-webkit-scrollbar { width: 5px; }
  .fit-panel > .fit-body::-webkit-scrollbar-button { display: none; height: 0; }
  .fit-panel > .fit-body::-webkit-scrollbar-track { background: transparent; }
  .fit-panel > .fit-body::-webkit-scrollbar-thumb { background: #363636; border-radius: 3px; }
  .fit-panel > .fit-body::-webkit-scrollbar-thumb:hover { background: #7d7973; }
  @-moz-document url-prefix() {
    .fit-panel > .fit-body { scrollbar-width: thin; scrollbar-color: #363636 transparent; }
  }
}
`;

export function PanelScrollbars() {
  return <style>{CSS}</style>;
}
