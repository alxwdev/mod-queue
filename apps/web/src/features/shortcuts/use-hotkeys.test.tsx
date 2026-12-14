import { act, createEvent, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { SettingsProvider } from '@/features/settings/settings-provider';
import { useSettings } from '@/features/settings/use-settings';
import { useHotkeys } from './use-hotkeys';

type Handlers = Parameters<typeof useHotkeys>[0];
type Options = Parameters<typeof useHotkeys>[1];
type Props = { handlers: Handlers; options?: Options };

function renderHotkeys(handlers: Handlers, options?: Options) {
  return renderHook<ReturnType<typeof useSettings>, Props>(
    (props) => {
      useHotkeys(props.handlers, props.options);
      return useSettings();
    },
    { initialProps: { handlers, options }, wrapper: SettingsProvider },
  );
}

function press(key: string, init: KeyboardEventInit = {}, target: Element = document.body) {
  fireEvent.keyDown(target, { key, ...init });
}

describe('useHotkeys', () => {
  afterEach(() => window.localStorage.clear());

  it('calls the handler of the pressed key with the event', () => {
    const approve = jest.fn();
    const next = jest.fn();
    const previous = jest.fn();
    renderHotkeys({ approve, next, previous });

    press('j');
    press('j');
    press('k');
    press('a');
    press('b');

    expect(next).toHaveBeenCalledTimes(2);
    expect(previous).toHaveBeenCalledTimes(1);
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve).toHaveBeenCalledWith(expect.objectContaining({ key: 'a' }));
  });

  it('runs ? with the Shift that types it', () => {
    const help = jest.fn();
    renderHotkeys({ help });

    press('?', { shiftKey: true });

    expect(help).toHaveBeenCalledTimes(1);
  });

  it('matches a letter that Caps Lock makes uppercase', () => {
    const approve = jest.fn();
    renderHotkeys({ approve });

    press('A');

    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('matches a letter of a non-Latin layout by the place of its key', () => {
    const approve = jest.fn();
    const next = jest.fn();
    renderHotkeys({ approve, next });

    // The Ukrainian layout types "о" on the J key and "ф" on the A key.
    press('о', { code: 'KeyJ' });
    press('ф', { code: 'KeyA' });

    expect(next).toHaveBeenCalledTimes(1);
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('matches a Latin letter by the letter, not by the place of its key', () => {
    const undo = jest.fn();
    renderHotkeys({ undo });

    // QWERTZ types "z" on the key that QWERTY has "y" on.
    press('z', { code: 'KeyY' });

    expect(undo).toHaveBeenCalledTimes(1);
  });

  it('ignores an event that a component handled already', () => {
    const approve = jest.fn();
    renderHotkeys({ approve });

    const event = createEvent.keyDown(document.body, { key: 'a' });
    event.preventDefault();
    fireEvent(document.body, event);

    expect(approve).not.toHaveBeenCalled();
  });

  it('ignores a key while an input method composes text', () => {
    const approve = jest.fn();
    renderHotkeys({ approve });

    press('a', { isComposing: true });

    expect(approve).not.toHaveBeenCalled();
  });

  it.each(['ctrlKey', 'metaKey', 'altKey'] as const)('ignores a key with %s', (modifier) => {
    const approve = jest.fn();
    const help = jest.fn();
    renderHotkeys({ approve, help });

    press('a', { [modifier]: true });
    press('?', { shiftKey: true, [modifier]: true });

    expect(approve).not.toHaveBeenCalled();
    expect(help).not.toHaveBeenCalled();
  });

  // Ctrl + Z undoes in most apps. It is not a single key, so the setting leaves it on (WCAG 2.1.4).
  it.each(['ctrlKey', 'metaKey'] as const)(
    'runs Z with %s as a shortcut of its own, also while single-key shortcuts are off',
    (modifier) => {
      window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
      const undo = jest.fn();
      const undoWithModifier = jest.fn();
      renderHotkeys({ undo, undoWithModifier });

      press('z', { [modifier]: true });
      // The Ukrainian layout types "я" on the Z key.
      press('я', { code: 'KeyZ', [modifier]: true });

      expect(undoWithModifier).toHaveBeenCalledTimes(2);
      expect(undo).not.toHaveBeenCalled();
    },
  );

  it('ignores Z with Ctrl and Shift, and with Ctrl and Alt', () => {
    const undoWithModifier = jest.fn();
    renderHotkeys({ undoWithModifier });

    press('Z', { ctrlKey: true, shiftKey: true });
    // Windows reports AltGr as Ctrl + Alt; it types characters on some layouts.
    press('z', { ctrlKey: true, altKey: true });

    expect(undoWithModifier).not.toHaveBeenCalled();
  });

  // A text field undoes its own typing.
  it('ignores Ctrl + Z in a text field', () => {
    const undoWithModifier = jest.fn();
    renderHotkeys({ undoWithModifier });
    render(<textarea aria-label="Message" />);

    press('z', { ctrlKey: true }, screen.getByRole('textbox', { name: 'Message' }));

    expect(undoWithModifier).not.toHaveBeenCalled();
  });

  it('ignores a letter with Shift', () => {
    const approve = jest.fn();
    renderHotkeys({ approve });

    press('A', { shiftKey: true });

    expect(approve).not.toHaveBeenCalled();
  });

  it.each<[string, ReactElement]>([
    ['an input', <input key="input" aria-label="Field" />],
    ['a textarea', <textarea key="textarea" aria-label="Field" />],
    [
      'a select',
      <select key="select" aria-label="Field">
        <option>One</option>
      </select>,
    ],
    ['a contenteditable element', <div key="editable" contentEditable aria-label="Field" />],
    ['a textbox', <div key="textbox" role="textbox" tabIndex={0} aria-label="Field" />],
    [
      'a combobox',
      <div
        key="combobox"
        role="combobox"
        tabIndex={0}
        aria-controls="field-options"
        aria-expanded="false"
        aria-label="Field"
      />,
    ],
    ['a searchbox', <div key="searchbox" role="searchbox" tabIndex={0} aria-label="Field" />],
  ])('ignores a key typed into %s', (_, field) => {
    const approve = jest.fn();
    renderHotkeys({ approve });
    render(field);

    press('a', {}, screen.getByLabelText('Field'));

    expect(approve).not.toHaveBeenCalled();
  });

  it.each(['dialog', 'alertdialog'])('ignores a key inside a %s', (role) => {
    const approve = jest.fn();
    renderHotkeys({ approve });
    render(
      <div role={role} aria-label="Confirm">
        <button type="button">OK</button>
      </div>,
    );

    press('a', {}, screen.getByRole('button', { name: 'OK' }));

    expect(approve).not.toHaveBeenCalled();
  });

  it('lets the keys through in a dialog with data-hotkeys-scope="queue"', () => {
    const approve = jest.fn();
    renderHotkeys({ approve });
    render(
      <div role="dialog" aria-label="Report" data-hotkeys-scope="queue">
        <button type="button">Close</button>
      </div>,
    );

    press('a', {}, screen.getByRole('button', { name: 'Close' }));

    expect(approve).toHaveBeenCalledTimes(1);
  });

  // Radix menus do not prevent the letter keys of their typeahead (owner's choice in 7.4).
  it('ignores a key inside a menu', () => {
    const approve = jest.fn();
    renderHotkeys({ approve });
    render(
      <div role="menu" aria-label="Reason">
        <div role="menuitem" tabIndex={-1}>
          Spam
        </div>
      </div>,
    );

    press('a', {}, screen.getByRole('menuitem', { name: 'Spam' }));

    expect(approve).not.toHaveBeenCalled();
  });

  it('repeats j and k while the key is held, but no other key', () => {
    const next = jest.fn();
    const previous = jest.fn();
    const approve = jest.fn();
    renderHotkeys({ next, previous, approve });

    press('j', { repeat: true });
    press('k', { repeat: true });
    press('a', { repeat: true });

    expect(next).toHaveBeenCalledTimes(1);
    expect(previous).toHaveBeenCalledTimes(1);
    expect(approve).not.toHaveBeenCalled();
  });

  it('turns the single-key shortcuts off with the setting', () => {
    const approve = jest.fn();
    const next = jest.fn();
    const help = jest.fn();
    const { result } = renderHotkeys({ approve, next, help });

    act(() => result.current.updateSettings({ shortcutsEnabled: false }));
    press('a');
    press('j');
    press('?', { shiftKey: true });

    expect(approve).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(help).not.toHaveBeenCalled();

    act(() => result.current.updateSettings({ shortcutsEnabled: true }));
    press('a');

    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('keeps a shortcut that is not single-key while single-key shortcuts are off', () => {
    window.localStorage.setItem('modqueue:settings', JSON.stringify({ shortcutsEnabled: false }));
    const escape = jest.fn();
    renderHotkeys({ escape });

    press('Escape');

    expect(escape).toHaveBeenCalledTimes(1);
  });

  it('does nothing while enabled is false', () => {
    const approve = jest.fn();
    const { rerender } = renderHotkeys({ approve }, { enabled: false });

    press('a');
    expect(approve).not.toHaveBeenCalled();

    rerender({ handlers: { approve }, options: { enabled: true } });
    press('a');
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('calls the handler of the latest render', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = renderHotkeys({ approve: first });

    rerender({ handlers: { approve: second } });
    press('a');

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('stops listening when it unmounts', () => {
    const approve = jest.fn();
    const { unmount } = renderHotkeys({ approve });

    unmount();
    press('a');

    expect(approve).not.toHaveBeenCalled();
  });
});
