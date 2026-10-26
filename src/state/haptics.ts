/**
 * Light haptic tap.
 *
 * iOS Safari has no vibration API, but since iOS 18 toggling a native
 * `<input type="checkbox" switch>` produces the system haptic. Clicking a
 * hidden label for such a switch is a widely used, unofficial way to get that
 * tap from a web app. Elsewhere it falls back to navigator.vibrate, and it is
 * a silent no-op where neither exists.
 */
let label: HTMLLabelElement | null = null;

export function haptic(): void {
  try {
    if (typeof document === 'undefined') return;
    if (!label) {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.id = 'haptic-switch';
      input.setAttribute('aria-hidden', 'true');
      input.tabIndex = -1;
      input.style.display = 'none';
      label = document.createElement('label');
      label.htmlFor = input.id;
      label.setAttribute('aria-hidden', 'true');
      label.style.display = 'none';
      document.body.append(input, label);
    }
    label.click();
    navigator.vibrate?.(8);
  } catch {
    /* haptics are optional */
  }
}
