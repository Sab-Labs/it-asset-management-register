import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { THEME_CHANNEL, THEME_COOKIE } from './theme';
import { ThemeSwitcher } from './theme-switcher';

function resetTheme(): void {
  document.cookie = `${THEME_COOKIE}=; Path=/; Max-Age=0`;
  delete document.documentElement.dataset.theme;
}

beforeEach(resetTheme);
afterEach(() => {
  cleanup();
  resetTheme();
});

const trigger = () => screen.getByRole('button', { name: 'Theme' });
const option = (name: string) => screen.getByRole('button', { name });

describe('ThemeSwitcher', () => {
  it('opens on Light and Dark only, with Light current at first', () => {
    render(<ThemeSwitcher />);
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('group', { name: 'Theme' })).toBeNull();

    fireEvent.click(trigger());

    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('group', { name: 'Theme' })).toBeTruthy();
    expect(option('Light').getAttribute('aria-pressed')).toBe('true');
    expect(option('Dark').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByRole('button', { name: 'System' })).toBeNull();
  });

  it('applies a choice, closes, returns focus and shows it as current next time', () => {
    render(<ThemeSwitcher />);
    fireEvent.click(trigger());

    fireEvent.click(option('Dark'));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(trigger());
    fireEvent.click(trigger());
    expect(option('Dark').getAttribute('aria-pressed')).toBe('true');
  });

  it('goes back to Light', () => {
    document.documentElement.dataset.theme = 'dark';
    render(<ThemeSwitcher />);
    fireEvent.click(trigger());

    fireEvent.click(option('Light'));

    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('closes on Escape and returns focus to the button', () => {
    render(<ThemeSwitcher />);
    fireEvent.click(trigger());

    fireEvent.keyDown(option('Light'), { key: 'Escape' });

    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('closes when the person clicks or tabs elsewhere, but not inside', () => {
    render(
      <>
        <ThemeSwitcher />
        <button type="button">Elsewhere</button>
      </>,
    );
    fireEvent.click(trigger());
    fireEvent.pointerDown(option('Light'));
    expect(screen.queryByRole('group')).not.toBeNull();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('group')).toBeNull();

    fireEvent.click(trigger());
    fireEvent.blur(option('Dark'), { relatedTarget: option('Elsewhere') });
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('sends both icons from the server, so CSS picks one without a flicker', () => {
    const html = renderToString(<ThemeSwitcher />);

    expect(html.match(/<svg/g)).toHaveLength(2);
  });

  describe('with another tab open', () => {
    const otherTab = { channel: new BroadcastChannel(THEME_CHANNEL) };
    beforeEach(() => {
      otherTab.channel.close();
      otherTab.channel = new BroadcastChannel(THEME_CHANNEL);
    });
    afterEach(() => {
      otherTab.channel.close();
    });

    it('tells it about a new choice', async () => {
      const heard: unknown[] = [];
      otherTab.channel.onmessage = (event) => heard.push(event.data);
      render(<ThemeSwitcher />);
      fireEvent.click(trigger());

      fireEvent.click(option('Dark'));

      await waitFor(() => expect(heard).toEqual(['dark']));
    });

    it('follows its choice, in an open menu too, and back to Light', async () => {
      render(<ThemeSwitcher />);
      fireEvent.click(trigger());

      otherTab.channel.postMessage('dark');
      await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
      expect(option('Dark').getAttribute('aria-pressed')).toBe('true');

      otherTab.channel.postMessage('light');
      await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'));
    });

    it('ignores anything that is not a theme', async () => {
      render(<ThemeSwitcher />);

      otherTab.channel.postMessage('dark');
      otherTab.channel.postMessage('blue');
      otherTab.channel.postMessage('system');
      otherTab.channel.postMessage({ theme: 'light' });
      await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(document.documentElement.dataset.theme).toBe('dark');
    });

    it('stops listening once it is gone', async () => {
      render(<ThemeSwitcher />).unmount();

      otherTab.channel.postMessage('dark');
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(document.documentElement.dataset.theme).toBeUndefined();
    });
  });
});
