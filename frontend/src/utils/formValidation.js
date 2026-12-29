import { useEffect } from 'react';

export function getRequestErrorMessage(err, fallback) {
  if (!err?.response) {
    if (err?.isAxiosError || err?.code === 'ERR_NETWORK') {
      return 'Không thể kết nối đến máy chủ API (cổng 5000). Vui lòng khởi động Backend.';
    }
    return err?.message || fallback;
  }
  return err.response.data?.message || fallback;
}

const supportsUserInvalid = () =>
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('selector(:user-invalid)');

/**
 * Dong bo thuoc tinh aria-invalid, aria-describedby va lop fallback cho bieu mau
 * chi hien thi loi sau khi nguoi dung da tuong tac (blur/submit), tranh bao loi som.
 */
export function useFormAriaSync(formRef) {
  useEffect(() => {
    const form = formRef?.current;
    if (!form) return undefined;

    const dirtyState = new WeakMap();
    const useNative = supportsUserInvalid();

    const announcer = document.createElement('div');
    announcer.setAttribute('aria-live', 'polite');
    announcer.className = 'visually-hidden';
    document.body.append(announcer);

    let announceTimer;
    let announcedField;

    const linkError = (el, shown) => {
      const errorId = el.dataset?.error;
      if (!errorId) return;
      const ids = (el.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
      else el.removeAttribute('aria-describedby');
    };

    const spokenText = (node) => {
      const copy = node.cloneNode(true);
      copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
      copy
        .querySelectorAll('[role="img"][aria-label]')
        .forEach((n) => n.replaceWith(`${n.getAttribute('aria-label')}: `));
      return copy.textContent.replace(/\s+/g, ' ').trim();
    };

    const announceError = (el) => {
      const errorId = el.dataset?.error;
      if (!errorId) return;
      const errorEl = document.getElementById(errorId);
      if (!errorEl) return;
      const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
      clearTimeout(announceTimer);
      announcer.textContent = '';
      announcedField = el;
      announceTimer = setTimeout(() => {
        announcer.textContent = label + spokenText(errorEl);
      }, 450);
    };

    const syncControl = (el, shouldAnnounce = false) => {
      if (!el?.matches?.('input, select, textarea')) return;

      let isInvalid = false;
      if (useNative) {
        isInvalid = el.matches(':user-invalid');
      } else {
        const state = dirtyState.get(el);
        isInvalid = Boolean(state?.hasBlurred && !el.validity.valid);
        const isValid = Boolean(state?.hasBlurred && el.validity.valid);
        el.classList.toggle('user-invalid-fallback', isInvalid);
        el.classList.toggle('user-valid-fallback', isValid);
      }

      if (isInvalid) {
        if (shouldAnnounce) announceError(el);
        el.setAttribute('aria-invalid', 'true');
        linkError(el, true);
      } else {
        el.setAttribute('aria-invalid', 'false');
        linkError(el, false);
        if (announcedField === el) {
          clearTimeout(announceTimer);
          announcer.textContent = '';
        }
      }
    };

    form.querySelectorAll('input, select, textarea').forEach((el) => {
      el.setAttribute('aria-invalid', 'false');
    });

    const onBlur = (e) => {
      const el = e.target;
      if (!el?.matches?.('input, select, textarea')) return;
      const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
      state.hasBlurred = true;
      dirtyState.set(el, state);
      syncControl(el, state.hasInteracted || !useNative);
    };

    const onInput = (e) => {
      const el = e.target;
      if (!el?.matches?.('input, select, textarea')) return;
      const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
      state.hasInteracted = true;
      dirtyState.set(el, state);
      syncControl(el, false);
    };

    const onChange = (e) => {
      const el = e.target;
      if (!el?.matches?.('input, select, textarea')) return;
      const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
      state.hasInteracted = true;
      state.hasBlurred = true;
      dirtyState.set(el, state);
      syncControl(el, true);
    };

    const onInvalid = (e) => {
      const el = e.target;
      if (!el?.matches?.('input, select, textarea')) return;
      dirtyState.set(el, { hasInteracted: true, hasBlurred: true });
      syncControl(el, false);
    };

    form.addEventListener('blur', onBlur, true);
    form.addEventListener('input', onInput);
    form.addEventListener('change', onChange, true);
    form.addEventListener('invalid', onInvalid, true);

    return () => {
      clearTimeout(announceTimer);
      form.removeEventListener('blur', onBlur, true);
      form.removeEventListener('input', onInput);
      form.removeEventListener('change', onChange, true);
      form.removeEventListener('invalid', onInvalid, true);
      announcer.remove();
    };
  }, [formRef]);
}
