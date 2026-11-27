/**
 * Tai cac polyfill mot cach co dieu kien (chi tai khi trinh duyet thieu ho tro native).
 */
export async function loadConditionalPolyfills() {
  const tasks = [];

  if (typeof globalThis.Temporal === 'undefined') {
    tasks.push(
      import('temporal-polyfill').then((mod) => {
        globalThis.Temporal = mod.Temporal;
        if (mod.toTemporalInstant && !Date.prototype.toTemporalInstant) {
          Date.prototype.toTemporalInstant = mod.toTemporalInstant;
        }
      })
    );
  }

  if (typeof HTMLElement !== 'undefined' && !Object.hasOwn(HTMLElement.prototype, 'popover')) {
    tasks.push(import('@oddbird/popover-polyfill'));
  }

  if (typeof HTMLElement !== 'undefined' && !Object.hasOwn(HTMLElement.prototype, 'focusGroup')) {
    tasks.push(
      import('@microsoft/focusgroup-polyfill').then(({ polyfill }) => {
        if (typeof polyfill === 'function') {
          polyfill();
        }
      })
    );
  }

  await Promise.all(tasks);
}

/**
 * Fallback cho dialog[closedby="any"] tren trinh duyet chua ho tro closedBy.
 */
export function attachDialogLightDismissFallback(dialogEl, onRequestClose) {
  if (!dialogEl || 'closedBy' in HTMLDialogElement.prototype) {
    return () => {};
  }

  const isOutside = (event) => {
    const rect = dialogEl.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  let pressedOutside = false;
  const handlePointerDown = (e) => {
    pressedOutside = isOutside(e);
  };
  const handlePointerUp = (e) => {
    if (pressedOutside && isOutside(e)) {
      if (typeof onRequestClose === 'function') {
        onRequestClose();
      } else {
        dialogEl.close('');
      }
    }
    pressedOutside = false;
  };

  dialogEl.addEventListener('pointerdown', handlePointerDown);
  dialogEl.addEventListener('pointerup', handlePointerUp);

  return () => {
    dialogEl.removeEventListener('pointerdown', handlePointerDown);
    dialogEl.removeEventListener('pointerup', handlePointerUp);
  };
}
