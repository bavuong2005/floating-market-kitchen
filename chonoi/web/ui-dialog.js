// Native dialogs make the background inert. Also wrap the two Tab edges so
// the browser's address bar doesn't take a gameplay shortcut on the next key.
export function keepDialogFocus(dialog) {
  dialog.addEventListener('keydown',event=>{
    if (event.key!=='Tab'||event.altKey||event.ctrlKey||event.metaKey||event.defaultPrevented) return;
    const stops = [...dialog.querySelectorAll('button,select,input,summary,[tabindex]')]
      .filter(node=>node.tabIndex>=0&&!node.disabled&&node.getClientRects().length);
    const current=stops.indexOf(document.activeElement);
    if (current<0||current===(event.shiftKey?0:stops.length-1)) {
      event.preventDefault();
      (event.shiftKey?stops.at(-1):stops[0])?.focus();
    }
  });
}
